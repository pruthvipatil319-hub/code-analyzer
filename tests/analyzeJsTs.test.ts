import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeJsTsCode } from '../server/analyzeJsTs.ts';

describe('analyzeJsTsCode', () => {
  it('returns zero findings for clean TypeScript code', () => {
    const cleanTs = `
      interface Account {
        id: string;
        balance: number;
      }

      export function parseAccount(raw: string): Account | null {
        try {
          const parsed = JSON.parse(raw) as Account;
          if (parsed == null) return null;
          return parsed;
        } catch (err) {
          console.error('Failed to parse account', err);
          return null;
        }
      }
    `;
    const result = analyzeJsTsCode(cleanTs, 'typescript', 'account.ts');
    assert.equal(result.syntaxErrorCount, 0);
    assert.equal(result.findings.length, 0);
  });

  it('detects syntax errors using the TypeScript/JS AST parser', () => {
    const broken = `const greeting = "hello";\nfunction broken( {\n  return 1;\n}`;
    const result = analyzeJsTsCode(broken, 'typescript', 'broken.ts');
    assert.ok(result.syntaxErrorCount >= 1);
    assert.ok(result.findings.some((f) => f.category === 'syntax' && f.severity === 'critical'));
  });

  it('detects direct and 1-hop SQL injection patterns while ignoring placeholders', () => {
    const vulnerable = `
      const apiKey = "MY_API_KEY";
      const realSecret = "sk_live_9876543210abcdef";
      async function findUser(db: any, userId: string) {
        const sql = \`SELECT * FROM users WHERE id = '\${userId}'\`;
        await db.query(sql);
        return db.execute("DELETE FROM sessions WHERE user_id = " + userId);
      }
    `;
    const result = analyzeJsTsCode(vulnerable, 'typescript', 'users.ts');
    const titles = result.findings.map((f) => f.title);
    assert.ok(titles.some((t) => t.includes("realSecret")));
    assert.ok(!titles.some((t) => t.includes("apiKey")));
    assert.equal(result.findings.filter((f) => f.title.includes('SQL injection')).length, 2);
  });

  it('detects XSS sinks, eval/new Function, unguarded JSON.parse, empty catch, var, and loose equality', () => {
    const buggyJs = `
      var count = 0;
      if (count == 1) {
        count++;
      }
      const data = JSON.parse(rawInput);
      el.innerHTML = userBio;
      eval(userExpr);
      try {
        doWork();
      } catch (e) {}
    `;
    const result = analyzeJsTsCode(buggyJs, 'javascript', 'legacy.js');
    const titles = result.findings.map((f) => f.title);
    assert.ok(titles.some((t) => t.includes("'var'")));
    assert.ok(titles.some((t) => t.includes("Loose equality '=='")));
    assert.ok(titles.some((t) => t.includes('JSON.parse()')));
    assert.ok(titles.some((t) => t.includes("'.innerHTML'")));
    assert.ok(titles.some((t) => t.includes("eval()")));
    assert.ok(titles.some((t) => t.includes('Empty catch block')));
  });
});
