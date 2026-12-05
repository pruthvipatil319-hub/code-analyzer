import type {
  EvaluationCategoryKey,
  EvaluationCategoryScore,
  Finding,
  QualityScore,
  Severity,
  SupportedLanguage,
} from '../src/types/codelens.ts';
import {
  computeEvaluationTotal,
  EVALUATION_CATEGORY_META,
  getCategoryStatus,
} from '../src/utils/evaluationScore.ts';

const SEVERITY_DEDUCTION: Record<Severity, { first: number; subsequent: number; cap: number }> = {
  critical: { first: 34, subsequent: 24, cap: 100 },
  high: { first: 18, subsequent: 14, cap: 100 },
  medium: { first: 9, subsequent: 7, cap: 55 },
  low: { first: 4, subsequent: 2, cap: 20 },
  info: { first: 1, subsequent: 1, cap: 5 },
};

export interface ScoringContext {
  code?: string;
  language?: SupportedLanguage;
  problemStatement?: string;
}

function deductFromFindings(subset: Finding[]): number {
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };

  for (const finding of subset) {
    counts[finding.severity] = (counts[finding.severity] ?? 0) + 1;
  }

  let totalDeduction = 0;
  (Object.keys(counts) as Severity[]).forEach((sev) => {
    const count = counts[sev];
    if (count === 0) return;
    const rule = SEVERITY_DEDUCTION[sev];
    const bucketPenalty = rule.first + Math.max(0, count - 1) * rule.subsequent;
    totalDeduction += Math.min(rule.cap, bucketPenalty);
  });

  return Math.min(100, totalDeduction);
}

function countPatternMatches(code: string, pattern: RegExp): number {
  const matches = code.match(pattern);
  return matches ? matches.length : 0;
}

function assessEfficiency(code: string | undefined, hasSyntaxError: boolean): { score: number | null; reason: string } {
  if (hasSyntaxError) {
    return {
      score: null,
      reason: 'Skipped because syntax errors prevented full control-flow evaluation.',
    };
  }

  if (!code) {
    return {
      score: 100,
      reason: 'No blocking synchronous calls or excessive nesting detected.',
    };
  }

  let deduction = 0;
  const reasons: string[] = [];

  const syncCalls = countPatternMatches(
    code,
    /\b(readFileSync|writeFileSync|appendFileSync|execSync|spawnSync|statSync|readdirSync)\b/g,
  );
  if (syncCalls > 0) {
    deduction += Math.min(42, syncCalls * 14);
    reasons.push(`${syncCalls} blocking synchronous call${syncCalls === 1 ? '' : 's'}`);
  }

  const deepLoops = countPatternMatches(code, /^(?: {12,}|\t{3,})(?:for|while)\b/gm);
  if (deepLoops > 0) {
    deduction += Math.min(30, deepLoops * 12);
    reasons.push('deeply nested loop structure');
  }

  const score = Math.max(0, 100 - deduction);
  return {
    score,
    reason:
      reasons.length === 0
        ? 'No blocking synchronous calls or excessive loop nesting detected.'
        : `Deducted for ${reasons.join(' and ')}.`,
  };
}

function assessTesting(
  code: string | undefined,
  findings: Finding[],
  fatalParseFailure: boolean,
): { score: number | null; reason: string } {
  if (!code) {
    return {
      score: null,
      reason: 'No unit tests or assertions included in this single-file snippet.',
    };
  }

  const hasTestFramework =
    /\b(describe|it|test)\s*\(/m.test(code) ||
    /\b(unittest|pytest|TestCase)\b/m.test(code) ||
    /\bdef\s+test_[a-zA-Z0-9_]+\s*\(/m.test(code);
  const hasAssertions = /\b(expect|assertEqual|assertTrue|assertRaises)\s*\(|\bassert\s+/m.test(code);

  if (!hasTestFramework && !hasAssertions) {
    return {
      score: null,
      reason: 'No unit tests or assertions detected in this snippet.',
    };
  }

  if (fatalParseFailure) {
    return {
      score: 0,
      reason: 'Submitted test code contains syntax errors preventing execution.',
    };
  }

  let deduction = deductFromFindings(findings);
  if (hasTestFramework && !hasAssertions) {
    deduction += 30;
    return {
      score: Math.max(0, 100 - deduction),
      reason: 'Test blocks detected without explicit assertions.',
    };
  }

  const score = Math.max(0, 100 - deduction);
  return {
    score,
    reason:
      findings.length === 0
        ? 'Test structure and assertions parsed cleanly with no issues.'
        : 'Scored from test assertions and detected syntax or reliability issues.',
  };
}

function assessAccessibility(
  code: string | undefined,
  findings: Finding[],
): { score: number | null; reason: string; linkedFindingCount: number } {
  if (!code) {
    return {
      score: null,
      reason: 'Not applicable — no UI markup or DOM rendering detected.',
      linkedFindingCount: 0,
    };
  }

  const hasUiMarkup =
    /<[A-Za-z][A-Za-z0-9]*(?:\s[^>]*|\/?)>/.test(code) ||
    /\bdocument\.(getElementById|querySelector|querySelectorAll|createElement|write|writeln)\b/.test(code) ||
    /\.(innerHTML|outerHTML)\b|dangerouslySetInnerHTML|\baria-[a-z-]+=/.test(code);

  if (!hasUiMarkup) {
    return {
      score: null,
      reason: 'Not applicable — no UI markup or DOM rendering detected.',
      linkedFindingCount: 0,
    };
  }

  const domFindings = findings.filter(
    (f) =>
      f.title.includes('innerHTML') ||
      f.title.includes('outerHTML') ||
      f.title.includes('dangerouslySetInnerHTML') ||
      f.title.includes('document.write'),
  );

  let deduction = deductFromFindings(domFindings);
  const notes: string[] = [];

  if (domFindings.length > 0) {
    notes.push(`${domFindings.length} unsafe DOM injection risk${domFindings.length === 1 ? '' : 's'}`);
  }

  const missingAlt = countPatternMatches(code, /<img\b(?![^>]*\balt=)[^>]*>/gi);
  if (missingAlt > 0) {
    deduction += Math.min(40, missingAlt * 20);
    notes.push('<img> missing alt attribute');
  }

  const clickableNonInteractive = countPatternMatches(
    code,
    /<(?:div|span)\b[^>]*\bonClick\b(?![^>]*(?:\brole=|\btabIndex=))[^>]*>/gi,
  );
  if (clickableNonInteractive > 0) {
    deduction += Math.min(40, clickableNonInteractive * 20);
    notes.push('clickable container missing role/keyboard support');
  }

  const unlabeledInputs = countPatternMatches(
    code,
    /<input\b(?![^>]*(?:\baria-label=|\baria-labelledby=|\bid=))[^>]*>/gi,
  );
  if (unlabeledInputs > 0) {
    deduction += Math.min(30, unlabeledInputs * 15);
    notes.push('input missing accessible label');
  }

  const score = Math.max(0, 100 - deduction);
  return {
    score,
    reason:
      notes.length === 0
        ? 'UI markup and DOM handling passed static accessibility checks.'
        : `Deducted for ${notes.join(', ')}.`,
    linkedFindingCount: domFindings.length,
  };
}

export function calculateQualityScore(
  findings: Finding[],
  context: ScoringContext = {},
): QualityScore {
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };

  for (const finding of findings) {
    counts[finding.severity] = (counts[finding.severity] ?? 0) + 1;
  }

  const fatalParseFailure = findings.some(
    (f) => f.id.startsWith('py-syntax') || f.title === 'Syntax error prevented parsing',
  );
  const hasAnySyntaxError = findings.some((f) => f.category === 'syntax');

  const qualityFindings = findings.filter((f) =>
    f.category === 'syntax' ||
    f.category === 'bug' ||
    f.category === 'reliability' ||
    f.category === 'maintainability',
  );
  const securityFindings = findings.filter((f) => f.category === 'security');
  const efficiencyFindings = findings.filter(
    (f) => f.category === 'reliability' || f.category === 'maintainability',
  );
  const testingFindings = findings.filter(
    (f) => f.category === 'syntax' || f.category === 'bug' || f.category === 'reliability',
  );

  const efficiencyEval = assessEfficiency(context.code, hasAnySyntaxError);
  const testingEval = assessTesting(context.code, testingFindings, fatalParseFailure);
  const a11yEval = assessAccessibility(context.code, findings);

  const scoreMap: Record<
    EvaluationCategoryKey,
    { score: number | null; reason: string; findingCount: number }
  > = {
    codeQuality: {
      score: Math.max(0, 100 - deductFromFindings(qualityFindings)),
      reason:
        qualityFindings.length === 0
          ? 'No syntax, bug, reliability, or maintainability issues flagged.'
          : `${qualityFindings.length} finding${qualityFindings.length === 1 ? '' : 's'} deducted deterministically by severity.`,
      findingCount: qualityFindings.length,
    },
    security: fatalParseFailure
      ? {
          score: null,
          reason: 'Skipped because syntax errors prevented full AST security inspection.',
          findingCount: securityFindings.length,
        }
      : {
          score: Math.max(0, 100 - deductFromFindings(securityFindings)),
          reason:
            securityFindings.length === 0
              ? 'No security vulnerabilities or unsafe sinks flagged.'
              : `${securityFindings.length} potential security ${securityFindings.length === 1 ? 'risk' : 'risks'} flagged.`,
          findingCount: securityFindings.length,
        },
    efficiency: {
      score: efficiencyEval.score,
      reason: efficiencyEval.reason,
      findingCount: efficiencyFindings.length,
    },
    testing: {
      score: testingEval.score,
      reason: testingEval.reason,
      findingCount: testingEval.score === null ? 0 : testingFindings.length,
    },
    accessibility: {
      score: a11yEval.score,
      reason: a11yEval.reason,
      findingCount: a11yEval.linkedFindingCount,
    },
    alignment: {
      score: null,
      reason: 'No task prompt or specification attached to verify alignment against.',
      findingCount: 0,
    },
  };

  const categories: EvaluationCategoryScore[] = EVALUATION_CATEGORY_META.map((meta) => {
    const entry = scoreMap[meta.key];
    return {
      key: meta.key,
      label: meta.label,
      score: entry.score,
      status: getCategoryStatus(entry.score),
      description: meta.description,
      reason: entry.reason,
      linkedCategories: [...meta.linkedCategories],
      findingCount: entry.findingCount,
    };
  });

  const total = computeEvaluationTotal(categories);
  const score = total.score;

  let band = 'Awaiting analysis';
  let explanation = 'Run code analysis to assess applicable categories.';

  if (score !== null) {
    band = 'Solid baseline';
    explanation = 'No critical or high-severity issues were detected in the assessed categories.';
    if (counts.critical > 0) {
      band = 'Critical issues present';
      explanation =
        'Syntax errors or critical-severity risks require attention before running or shipping this code.';
    } else if (score < 45) {
      band = 'High-severity risks present';
      explanation =
        'Multiple high-severity or compounding issues were detected across assessed categories.';
    } else if (score < 70) {
      band = 'Material risks found';
      explanation = 'Multiple security or reliability issues were flagged and should be addressed.';
    } else if (score < 90) {
      band = 'Needs targeted fixes';
      explanation = 'The structure is generally sound, with targeted fixes to resolve.';
    } else if (findings.length > 0) {
      explanation = 'Only minor maintainability notes were detected.';
    }
  }

  const unassessedCount = total.totalCategories - total.assessedCount;
  const formulaSummary =
    score === null
      ? 'No categories could be assessed yet.'
      : `Equal-weight average of ${total.assessedCount} assessed ${total.assessedCount === 1 ? 'category' : 'categories'}${
          unassessedCount > 0
            ? ` (${unassessedCount} not assessed excluded)`
            : ''
        }, computed directly from category scores.`;

  return {
    score,
    band,
    explanation,
    formulaSummary,
    disclaimer:
      'Total equals the arithmetic mean of assessed categories (0.00–100.00). Unassessed categories are excluded rather than scored as 0.',
    assessedCount: total.assessedCount,
    totalCategories: total.totalCategories,
    severityCounts: counts,
    categories,
  };
}
