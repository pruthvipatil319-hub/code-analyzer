import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp, MAX_CODE_CHARS, mergeFindings } from '../server/app.ts';
import type { AnalysisResponse, Finding, ServerStatusResponse } from '../src/types/codelens.ts';

async function startTestServer(options: Parameters<typeof createApp>[0]) {
  const app = createApp(options);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Expected TCP address');
  }
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

describe('CodeLens HTTP API', () => {
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const started = await startTestServer({
      isProd: true,
      disableAi: true,
      enableRateLimit: false,
    });
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves /api/status with security headers and omits x-powered-by', async () => {
    const res = await fetch(`${baseUrl}/api/status`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));

    const body = (await res.json()) as ServerStatusResponse;
    assert.equal(body.maxCodeChars, MAX_CODE_CHARS);
    assert.deepEqual(body.supportedLanguages, ['python', 'javascript', 'typescript']);
    assert.equal(body.mode, 'local-only');
  });

  it('rejects malformed, empty, null-byte, non-JSON, and oversized submissions', async () => {
    const nonJson = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'x = 1',
    });
    assert.equal(nonJson.status, 415);

    const emptyRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    const nullByteRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'const x = 1;\0' }),
    });
    assert.equal(nullByteRes.status, 400);

    const badLang = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'const x = 1;', language: 'ruby' }),
    });
    assert.equal(badLang.status, 400);

    const oversized = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'a'.repeat(MAX_CODE_CHARS + 1) }),
    });
    assert.equal(oversized.status, 413);
  });

  it('reports unsupported languages cleanly without fabricated findings', async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'package main\nfunc main() {\n  println("hello")\n}',
        language: 'auto',
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as AnalysisResponse;
    assert.equal(data.supported, false);
    assert.equal(data.language, 'unsupported');
    assert.equal(data.detectedLanguageLabel, 'Go');
    assert.equal(data.qualityScore, null);
    assert.deepEqual(data.findings, []);
  });

  it('analyzes Python and TypeScript submissions end-to-end', async () => {
    const pyRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'def f(x):\n    if x == None:\n        return 0\n    return x\n',
        language: 'auto',
      }),
    });
    assert.equal(pyRes.status, 200);
    const pyData = (await pyRes.json()) as AnalysisResponse;
    assert.equal(pyData.supported, true);
    assert.equal(pyData.language, 'python');
    assert.ok((pyData.qualityScore?.score ?? 100) < 100);
    assert.ok(pyData.improvedCode?.includes('x is None'));

    const tsRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'export const add = (a: number, b: number): number => a + b;\n',
        language: 'typescript',
      }),
    });
    assert.equal(tsRes.status, 200);
    const tsData = (await tsRes.json()) as AnalysisResponse;
    assert.equal(tsData.supported, true);
    assert.equal(tsData.qualityScore?.score, 100);
    assert.equal(tsData.findings.length, 0);
  });

  it('enforces per-IP rate limiting on POST /api/analyze', async () => {
    const limited = await startTestServer({
      disableAi: true,
      enableRateLimit: true,
      rateLimitMax: 2,
      rateLimitWindowMs: 60_000,
    });
    try {
      const makeReq = () =>
        fetch(`${limited.baseUrl}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: 'const x = 1;', language: 'javascript' }),
        });

      assert.equal((await makeReq()).status, 200);
      assert.equal((await makeReq()).status, 200);
      const third = await makeReq();
      assert.equal(third.status, 429);
      assert.ok(third.headers.get('retry-after'));
    } finally {
      await new Promise<void>((resolve, reject) => {
        limited.server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});

describe('mergeFindings', () => {
  it('deduplicates overlapping AI findings on the same line/category and sorts by severity', () => {
    const base: Omit<Finding, 'id' | 'severity' | 'category' | 'lineStart' | 'source'> = {
      title: 'Issue',
      lineEnd: 1,
      explanation: 'Exp',
      whyItMatters: 'Why',
      suggestedFix: 'Fix',
      confidence: 'high',
      isPotentialRisk: false,
    };

    const local: Finding[] = [
      { ...base, id: 'l1', source: 'local-ast', severity: 'low', category: 'bug', lineStart: 4 },
    ];
    const ai: Finding[] = [
      { ...base, id: 'a1', source: 'ai-review', severity: 'medium', category: 'bug', lineStart: 4 },
      { ...base, id: 'a2', source: 'ai-review', severity: 'critical', category: 'security', lineStart: 2 },
    ];

    const merged = mergeFindings(local, ai);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'a2');
    assert.equal(merged[1].id, 'l1');
  });
});
