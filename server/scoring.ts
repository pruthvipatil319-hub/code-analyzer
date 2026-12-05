import { Finding, QualityScore, Severity } from '../src/types/codelens';

const SEVERITY_DEDUCTION: Record<Severity, { first: number; subsequent: number; cap: number }> = {
  critical: { first: 25, subsequent: 18, cap: 75 },
  high: { first: 16, subsequent: 12, cap: 55 },
  medium: { first: 8, subsequent: 6, cap: 36 },
  low: { first: 3, subsequent: 2, cap: 15 },
  info: { first: 1, subsequent: 1, cap: 5 },
};

export function calculateQualityScore(findings: Finding[]): QualityScore {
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

  let totalDeduction = 0;
  (Object.keys(counts) as Severity[]).forEach((sev) => {
    const count = counts[sev];
    if (count === 0) return;
    const rule = SEVERITY_DEDUCTION[sev];
    const bucketPenalty = rule.first + Math.max(0, count - 1) * rule.subsequent;
    totalDeduction += Math.min(rule.cap, bucketPenalty);
  });

  const score = Math.max(0, Math.min(100, 100 - totalDeduction));

  let band = 'Solid baseline';
  let explanation = 'No critical or high-severity issues were detected in this snippet.';
  if (counts.critical > 0) {
    band = 'Critical issues present';
    explanation = 'Syntax errors or critical-severity risks require attention before running or shipping this code.';
  } else if (score < 45) {
    band = 'High-severity risks present';
    explanation = 'Multiple high-severity or compounding issues were detected and should be fixed before shipping.';
  } else if (score < 70) {
    band = 'Material risks found';
    explanation = 'Multiple security or reliability issues were flagged and should be addressed.';
  } else if (score < 90) {
    band = 'Needs targeted fixes';
    explanation = 'The structure is generally sound, with a few specific bugs or improvements to resolve.';
  } else if (findings.length > 0) {
    explanation = 'Only minor maintainability notes were detected.';
  }

  return {
    score,
    band,
    explanation,
    disclaimer:
      'Score is computed deterministically from reported findings (0–100). A high score does not guarantee code is bug-free or secure.',
    severityCounts: counts,
  };
}
