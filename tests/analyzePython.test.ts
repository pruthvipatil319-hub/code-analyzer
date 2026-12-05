import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzePythonCode } from '../server/analyzePython.ts';

describe('analyzePythonCode', () => {
  it('returns zero findings for clean idiomatic Python code', async () => {
    const cleanPy = `
import os

def get_user(cursor, user_id: str):
    if user_id is None:
        return None
    cursor.execute("SELECT id, name FROM users WHERE id = %s", (user_id,))
    return cursor.fetchone()
`;
    const result = await analyzePythonCode(cleanPy);
    assert.equal(result.pythonAvailable, true);
    assert.equal(result.syntaxError, false);
    assert.equal(result.findings.length, 0);
  });

  it('reports Python AST syntax errors with accurate line numbers', async () => {
    const brokenPy = `def bad_func(x):\n    if x > 0\n        return x\n`;
    const result = await analyzePythonCode(brokenPy);
    assert.equal(result.syntaxError, true);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].category, 'syntax');
    assert.equal(result.findings[0].severity, 'critical');
    assert.equal(result.findings[0].lineStart, 2);
  });

  it('detects security risks and correctness issues via Python AST', async () => {
    const riskyPy = `
import yaml
import subprocess

API_SECRET = "prod_secret_token_991122"

def load_data(cursor, raw, items=[]):
    query = f"SELECT * FROM records WHERE name = '{raw}'"
    cursor.execute(query)
    data = yaml.load(raw)
    subprocess.run(f"echo {raw}", shell=True)
    if data == None:
        try:
            return eval(raw)
        except:
            pass
    return items
`;
    const result = await analyzePythonCode(riskyPy);
    assert.equal(result.syntaxError, false);
    const titles = result.findings.map((f) => f.title);

    assert.ok(titles.some((t) => t.includes('API_SECRET')));
    assert.ok(titles.some((t) => t.includes('Mutable default')));
    assert.ok(titles.some((t) => t.includes('SQL injection')));
    assert.ok(titles.some((t) => t.includes('SafeLoader')));
    assert.ok(titles.some((t) => t.includes('Shell command invocation')));
    assert.ok(titles.some((t) => t.includes('equality check with None')));
    assert.ok(titles.some((t) => t.includes('eval()')));
    assert.ok(titles.some((t) => t.includes('Bare') || t.includes('Silent')));
  });

  it('does not execute submitted Python code', async () => {
    const sideEffectPy = `raise RuntimeError("Should never run")\nimport sys\nsys.exit(99)\n`;
    const result = await analyzePythonCode(sideEffectPy);
    assert.equal(result.pythonAvailable, true);
    assert.equal(result.syntaxError, false);
    assert.equal(result.errorMessage, undefined);
  });
});
