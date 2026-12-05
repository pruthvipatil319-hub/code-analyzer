import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateLocalRefactor } from '../server/localRefactor.ts';
import { calculateQualityScore } from '../server/scoring.ts';
import type { Finding } from '../src/types/codelens.ts';
import {
  buildUnassessedCategories,
  computeEvaluationTotal,
  formatEvaluationScore,
} from '../src/utils/evaluationScore.ts';
import { computeLineDiff } from '../src/utils/lineDiff.ts';

function makeFinding(overrides: Partial<Finding>): Finding {
  return {
    id: 'f-1',
    source: 'local-static',
    title: 'Sample issue',
    category: 'bug',
    severity: 'medium',
    lineStart: 1,
    lineEnd: 1,
    explanation: 'Sample explanation',
    whyItMatters: 'Matters',
    suggestedFix: 'Fix it',
    confidence: 'high',
    isPotentialRisk: false,
    ...overrides,
  };
}

describe('computeEvaluationTotal & formatting', () => {
  it('excludes null (Not assessed) categories and averages assessed ones to two decimal places', () => {
    const result = computeEvaluationTotal([
      { score: 84 },
      { score: 83 },
      { score: 100 },
      { score: 0 }, // genuine 0 must be included
      { score: 78 },
      { score: 98 },
    ]);
    assert.equal(result.assessedCount, 6);
    assert.equal(result.score, 73.83);
    assert.equal(formatEvaluationScore(result.score), '73.83');

    const partial = computeEvaluationTotal([
      { score: 84 },
      { score: 83 },
      { score: 100 },
      { score: null }, // unassessed excluded
      { score: null },
      { score: null },
    ]);
    assert.equal(partial.assessedCount, 3);
    assert.equal(partial.score, 89);
    assert.equal(formatEvaluationScore(partial.score), '89.00');
  });

  it('returns null and Awaiting analysis when no categories are assessed', () => {
    const unassessed = buildUnassessedCategories();
    const total = computeEvaluationTotal(unassessed);
    assert.equal(total.assessedCount, 0);
    assert.equal(total.score, null);
    assert.equal(formatEvaluationScore(total.score), 'Awaiting analysis');
  });
});

describe('calculateQualityScore', () => {
  it('returns 100.00 Solid baseline when no findings are reported and marks unapplicable categories Not assessed', () => {
    const result = calculateQualityScore([], {
      code: 'export const add = (a: number, b: number) => a + b;\n',
      language: 'typescript',
    });
    assert.equal(result.score, 100);
    assert.equal(result.band, 'Solid baseline');
    assert.equal(result.assessedCount, 3); // Code Quality, Security, Efficiency

    const byKey = Object.fromEntries(result.categories.map((c) => [c.key, c]));
    assert.equal(byKey.codeQuality.score, 100);
    assert.equal(byKey.security.score, 100);
    assert.equal(byKey.efficiency.score, 100);
    assert.equal(byKey.testing.score, null);
    assert.equal(byKey.testing.status, 'not-assessed');
    assert.equal(byKey.accessibility.score, null);
    assert.equal(byKey.alignment.score, null);
  });

  it('distinguishes genuine 0 scores from Not assessed (null)', () => {
    // 4 critical security issues drive Security genuinely to 0
    const criticalSec = Array.from({ length: 4 }, (_, idx) =>
      makeFinding({ id: `sec-${idx}`, category: 'security', severity: 'critical' }),
    );
    const result = calculateQualityScore(criticalSec, {
      code: 'const s = "secret";',
      language: 'javascript',
    });
    const byKey = Object.fromEntries(result.categories.map((c) => [c.key, c]));
    assert.equal(byKey.security.score, 0);
    assert.equal(byKey.security.status, 'low');
    assert.equal(byKey.testing.score, null);
    assert.equal(byKey.testing.status, 'not-assessed');
    // Assessed = codeQuality(100), security(0), efficiency(100) => 200/3 = 66.67
    assert.equal(result.score, 66.67);
  });

  it('labels critical findings vs compounding high-severity findings accurately', () => {
    const oneCritical = calculateQualityScore([makeFinding({ severity: 'critical' })]);
    assert.equal(oneCritical.band, 'Critical issues present');

    const manyHigh = calculateQualityScore([
      makeFinding({ id: '1', category: 'bug', severity: 'high' }),
      makeFinding({ id: '2', category: 'bug', severity: 'high' }),
      makeFinding({ id: '3', category: 'bug', severity: 'high' }),
      makeFinding({ id: '4', category: 'bug', severity: 'high' }),
      makeFinding({ id: '5', category: 'bug', severity: 'high' }),
      makeFinding({ id: '6', category: 'bug', severity: 'high' }),
      makeFinding({ id: '7', category: 'security', severity: 'high' }),
      makeFinding({ id: '8', category: 'security', severity: 'high' }),
      makeFinding({ id: '9', category: 'security', severity: 'high' }),
      makeFinding({ id: '10', category: 'security', severity: 'high' }),
      makeFinding({ id: '11', category: 'security', severity: 'high' }),
      makeFinding({ id: '12', category: 'security', severity: 'high' }),
    ]);
    assert.ok(manyHigh.score !== null && manyHigh.score < 45);
    assert.equal(manyHigh.severityCounts.critical, 0);
    assert.equal(manyHigh.band, 'High-severity risks present');
  });

  it('assesses Accessibility on UI/DOM snippets and Testing when test assertions are present', () => {
    const uiAndTestCode = `
      describe('Profile', () => {
        it('renders image', () => {
          const el = <img src="avatar.png" />;
          expect(el).toBeTruthy();
        });
      });
    `;
    const result = calculateQualityScore([], { code: uiAndTestCode, language: 'typescript' });
    const byKey = Object.fromEntries(result.categories.map((c) => [c.key, c]));
    assert.equal(byKey.testing.score, 100);
    assert.equal(byKey.accessibility.score, 80); // missing alt attribute (-20)
    assert.equal(byKey.alignment.score, null);
    assert.equal(result.assessedCount, 5);
    assert.equal(result.score, 96);
  });
});

describe('generateLocalRefactor', () => {
  it('refuses automated refactor when syntax errors exist', () => {
    const res = generateLocalRefactor('def x(:\n  pass', 'python', [
      makeFinding({ category: 'syntax', severity: 'critical' }),
    ]);
    assert.equal(res.improvedCode, null);
    assert.match(res.note ?? '', /syntax error/i);
  });

  it('performs conservative Python mechanical fixes', () => {
    const src = `def check(x, data):\n    if x == None:\n        try:\n            return yaml.load(data)\n        except:\n            return None\n`;
    const res = generateLocalRefactor(src, 'python', [makeFinding({ category: 'bug' })]);
    assert.ok(res.improvedCode);
    assert.match(res.improvedCode, /x is None/);
    assert.match(res.improvedCode, /yaml\.safe_load\(data\)/);
    assert.match(res.improvedCode, /except Exception as exc:/);
  });

  it('performs conservative JS/TS fixes while preserving == null', () => {
    const src = `var count = 1;\nif (count == 2 && item == null) {\n  el.innerHTML = msg;\n}\n`;
    const res = generateLocalRefactor(src, 'javascript', [makeFinding({ category: 'bug' })]);
    assert.ok(res.improvedCode);
    assert.match(res.improvedCode, /^let count = 1;/m);
    assert.match(res.improvedCode, /count === 2/);
    assert.match(res.improvedCode, /item == null/);
    assert.match(res.improvedCode, /el\.textContent = msg;/);
  });
});

describe('computeLineDiff', () => {
  it('computes additions, removals, and preserved lines with line numbers', () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nb2\nc\nd');
    assert.deepEqual(
      diff.map((d) => [d.type, d.text]),
      [
        ['same', 'a'],
        ['remove', 'b'],
        ['add', 'b2'],
        ['same', 'c'],
        ['add', 'd'],
      ],
    );
  });
});
