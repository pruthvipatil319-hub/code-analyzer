import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import express, { type Request, type Response, type NextFunction } from 'express';
import { analyzeJsTsCode } from './analyzeJsTs.ts';
import { analyzePythonCode } from './analyzePython.ts';
import { runGeminiReview } from './geminiReview.ts';
import { detectLanguage } from './languageDetect.ts';
import { generateLocalRefactor } from './localRefactor.ts';
import { calculateQualityScore } from './scoring.ts';
import type {
  AnalysisResponse,
  Finding,
  LanguageOption,
  ServerStatusResponse,
  SupportedLanguage,
} from '../src/types/codelens.ts';

const execFileAsync = promisify(execFile);

export const MAX_CODE_CHARS = 80_000;

let pythonAvailableCache: boolean | null = null;

export async function checkPythonAvailable(): Promise<boolean> {
  if (pythonAvailableCache !== null) return pythonAvailableCache;
  try {
    await execFileAsync('python3', ['--version'], { timeout: 2000 });
    pythonAvailableCache = true;
  } catch {
    pythonAvailableCache = false;
  }
  return pythonAvailableCache;
}

export function mergeFindings(localFindings: Finding[], aiFindings: Finding[]): Finding[] {
  const merged = [...localFindings];
  for (const aiItem of aiFindings) {
    const overlaps = localFindings.some(
      (localItem) =>
        Math.abs(localItem.lineStart - aiItem.lineStart) <= 1 &&
        (localItem.category === aiItem.category ||
          (localItem.category === 'syntax' && aiItem.category === 'syntax')),
    );
    if (!overlaps) {
      merged.push(aiItem);
    }
  }

  const severityRank: Record<Finding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };

  return merged.sort((a, b) => {
    const sevDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.lineStart - b.lineStart;
  });
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();

    // Keep bucket map bounded so long-lived servers do not grow unboundedly
    if (buckets.size > 2000) {
      for (const [key, entry] of buckets.entries()) {
        if (entry.resetAt <= now) {
          buckets.delete(key);
        }
      }
      if (buckets.size > 2000) {
        buckets.clear();
      }
    }

    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(clientKey);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientKey, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many analysis requests. Please wait ${retryAfterSec}s before trying again.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export interface CreateAppOptions {
  isProd?: boolean;
  enableRateLimit?: boolean;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  disableAi?: boolean;
}

export function createApp(options: CreateAppOptions = {}) {
  const {
    isProd = false,
    enableRateLimit = true,
    rateLimitMax = 45,
    rateLimitWindowMs = 60_000,
    disableAi = false,
  } = options;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; '),
      );
    }
    next();
  });

  app.use(express.json({ limit: '160kb' }));

  // Never log submitted source code; return clear JSON for oversized or malformed payloads
  app.use(
    (
      err: { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction,
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error: `Submission exceeds the ${Math.round(MAX_CODE_CHARS / 1000)} KB size limit.`,
        });
        return;
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      next(err);
    },
  );

  app.get('/api/status', async (_req, res) => {
    const aiConfigured = !disableAi && Boolean(process.env.GEMINI_API_KEY?.trim());
    const pythonAvailable = await checkPythonAvailable();
    const payload: ServerStatusResponse = {
      aiConfigured,
      mode: aiConfigured ? 'ai-assisted' : 'local-only',
      supportedLanguages: ['python', 'javascript', 'typescript'],
      maxCodeChars: MAX_CODE_CHARS,
      pythonAvailable,
    };
    res.json(payload);
  });

  const analyzeMiddlewares = enableRateLimit
    ? [createRateLimiter({ windowMs: rateLimitWindowMs, maxRequests: rateLimitMax })]
    : [];

  app.post('/api/analyze', ...analyzeMiddlewares, async (req, res) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Request Content-Type must be application/json.' });
      return;
    }

    const body = req.body as {
      code?: unknown;
      language?: unknown;
      filename?: unknown;
    } | null;

    if (!body || typeof body.code !== 'string') {
      res.status(400).json({ error: 'Please provide source code as a text string.' });
      return;
    }

    const code = body.code;
    if (code.includes('\0')) {
      res.status(400).json({ error: 'Source code contains invalid null bytes.' });
      return;
    }

    if (!code.trim()) {
      res.status(400).json({ error: 'Source code is empty. Paste code or load a sample first.' });
      return;
    }

    if (code.length > MAX_CODE_CHARS) {
      res.status(413).json({
        error: `Source file is too large (${code.length.toLocaleString()} characters). Maximum allowed is ${MAX_CODE_CHARS.toLocaleString()} characters.`,
      });
      return;
    }

    const requestedLang = (
      typeof body.language === 'string' ? body.language : 'auto'
    ) as LanguageOption;
    const allowedLangs = new Set<LanguageOption>(['auto', 'python', 'javascript', 'typescript']);
    if (!allowedLangs.has(requestedLang)) {
      res.status(400).json({ error: 'Unsupported language parameter.' });
      return;
    }

    if (typeof body.filename === 'string' && body.filename.includes('\0')) {
      res.status(400).json({ error: 'Filename contains invalid null bytes.' });
      return;
    }

    const filename =
      typeof body.filename === 'string' && body.filename.length <= 200
        ? path.basename(body.filename)
        : undefined;

    const aiConfigured = !disableAi && Boolean(process.env.GEMINI_API_KEY?.trim());
    const lineCount = code.split(/\r?\n/).length;

    let resolvedLang: SupportedLanguage | 'unsupported';
    let detectedLanguageLabel = '';
    let unsupportedReason: string | undefined;

    if (requestedLang === 'auto') {
      const detection = detectLanguage(code, filename);
      resolvedLang = detection.detected;
      detectedLanguageLabel = detection.label;
      if (resolvedLang === 'unsupported') {
        unsupportedReason = detection.reason;
      }
    } else {
      resolvedLang = requestedLang;
      detectedLanguageLabel =
        requestedLang === 'python'
          ? 'Python'
          : requestedLang === 'typescript'
            ? 'TypeScript'
            : 'JavaScript';
    }

    if (resolvedLang === 'unsupported') {
      const unsupportedPayload: AnalysisResponse = {
        supported: false,
        language: 'unsupported',
        detectedLanguageLabel,
        unsupportedReason:
          unsupportedReason ??
          `${detectedLanguageLabel} is not currently supported. CodeLens analyzes Python, JavaScript, and TypeScript.`,
        analysisMode: aiConfigured ? 'ai-assisted' : 'local-only',
        aiStatus: {
          configured: aiConfigured,
          used: false,
        },
        summary: `${detectedLanguageLabel} was detected, which is outside the supported languages (Python, JavaScript, TypeScript).`,
        qualityScore: null,
        findings: [],
        improvedCode: null,
        improvedCodeSource: null,
        lineCount,
      };
      res.json(unsupportedPayload);
      return;
    }

    let localFindings: Finding[] = [];
    let localRuntimeWarning: string | undefined;

    if (resolvedLang === 'python') {
      const pyResult = await analyzePythonCode(code);
      localFindings = pyResult.findings;
      if (pyResult.errorMessage) {
        localRuntimeWarning = pyResult.errorMessage;
      }
    } else {
      const jsResult = analyzeJsTsCode(code, resolvedLang, filename);
      localFindings = jsResult.findings;
    }

    // Optional server-side Gemini enhancement
    let aiFindings: Finding[] = [];
    let aiUsed = false;
    let aiFallbackReason: string | undefined;
    let aiImprovedCode: string | null = null;
    let aiSummary: string | undefined;

    if (aiConfigured) {
      const aiResult = await runGeminiReview(code, resolvedLang, localFindings);
      aiUsed = aiResult.used;
      aiFindings = aiResult.findings;
      aiImprovedCode = aiResult.improvedCode;
      aiSummary = aiResult.summary;
      aiFallbackReason = aiResult.fallbackReason;
    }

    const combinedFindings = mergeFindings(localFindings, aiFindings);
    const qualityScore = calculateQualityScore(combinedFindings, {
      code,
      language: resolvedLang,
    });

    let improvedCode: string | null = aiImprovedCode;
    let improvedCodeSource: AnalysisResponse['improvedCodeSource'] = aiImprovedCode
      ? 'ai-review'
      : null;
    let improvedCodeNote: string | undefined;

    if (!improvedCode) {
      const localRefactor = generateLocalRefactor(code, resolvedLang, combinedFindings);
      improvedCode = localRefactor.improvedCode;
      improvedCodeSource = localRefactor.improvedCode ? 'local-refactor' : null;
      improvedCodeNote = localRefactor.note;
    } else {
      improvedCodeNote =
        'Suggested revision generated by AI review. Verify behavior before applying to production.';
    }

    if (localRuntimeWarning) {
      aiFallbackReason = aiFallbackReason
        ? `${localRuntimeWarning} ${aiFallbackReason}`
        : localRuntimeWarning;
    }

    const mode: AnalysisResponse['analysisMode'] = aiUsed ? 'ai-assisted' : 'local-only';

    const defaultSummary =
      combinedFindings.length === 0
        ? `Analyzed ${lineCount} line${lineCount === 1 ? '' : 's'} of ${detectedLanguageLabel} with no issues flagged.`
        : `Found ${combinedFindings.length} item${combinedFindings.length === 1 ? '' : 's'} across ${lineCount} lines of ${detectedLanguageLabel}.`;

    const responsePayload: AnalysisResponse = {
      supported: true,
      language: resolvedLang,
      detectedLanguageLabel,
      analysisMode: mode,
      aiStatus: {
        configured: aiConfigured,
        used: aiUsed,
        fallbackReason: aiFallbackReason,
      },
      summary: aiSummary || defaultSummary,
      qualityScore,
      findings: combinedFindings,
      improvedCode,
      improvedCodeSource,
      improvedCodeNote,
      lineCount,
    };

    res.json(responsePayload);
  });

  return app;
}
