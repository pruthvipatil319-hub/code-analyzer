import type {
  Category,
  EvaluationCategoryKey,
  EvaluationCategoryScore,
  EvaluationCategoryStatus,
} from '../types/codelens.ts';

export interface EvaluationCategoryMeta {
  key: EvaluationCategoryKey;
  label: string;
  description: string;
  linkedCategories: Category[];
}

export const EVALUATION_CATEGORY_META: readonly EvaluationCategoryMeta[] = [
  {
    key: 'codeQuality',
    label: 'Code Quality',
    description:
      'Measures syntax validity, bug prevention, error handling, and code maintainability.',
    linkedCategories: ['syntax', 'bug', 'reliability', 'maintainability'],
  },
  {
    key: 'security',
    label: 'Security',
    description:
      'Checks for hard-coded secrets, SQL/HTML injection sinks, unsafe deserialization, and dynamic execution.',
    linkedCategories: ['security'],
  },
  {
    key: 'efficiency',
    label: 'Efficiency',
    description:
      'Evaluates control-flow simplicity, synchronous blocking calls, and deeply nested loops when syntax parses cleanly.',
    linkedCategories: ['reliability', 'maintainability'],
  },
  {
    key: 'testing',
    label: 'Testing',
    description:
      'Assesses unit tests or assertions included in the submitted code. Marked Not assessed when no tests are present.',
    linkedCategories: ['syntax', 'bug', 'reliability'],
  },
  {
    key: 'accessibility',
    label: 'Accessibility',
    description:
      'Checks UI markup and DOM rendering for semantic elements, labels, alt text, and safe DOM updates.',
    linkedCategories: ['security', 'bug', 'maintainability'],
  },
  {
    key: 'alignment',
    label: 'Problem Statement Alignment',
    description:
      'Evaluates adherence to a user task prompt or specification. Requires an attached problem brief to assess.',
    linkedCategories: [],
  },
] as const;

export function getCategoryStatus(score: number | null): EvaluationCategoryStatus {
  if (score === null || !Number.isFinite(score)) {
    return 'not-assessed';
  }
  if (score >= 85) return 'strong';
  if (score >= 60) return 'moderate';
  return 'low';
}

export function getCategoryStatusLabel(status: EvaluationCategoryStatus): string {
  switch (status) {
    case 'strong':
      return 'Strong';
    case 'moderate':
      return 'Moderate';
    case 'low':
      return 'Low';
    case 'not-assessed':
      return 'Not assessed';
  }
}

export interface ComputedEvaluationTotal {
  score: number | null;
  assessedCount: number;
  totalCategories: number;
}

/**
 * Computes the overall evaluation score strictly as the equal-weight arithmetic mean
 * of assessed categories (where score is a finite number in [0, 100]), rounded to
 * two decimal places. Categories with `score === null` are excluded.
 */
export function computeEvaluationTotal(
  categories: ReadonlyArray<Pick<EvaluationCategoryScore, 'score'>>,
): ComputedEvaluationTotal {
  const assessedScores: number[] = [];
  for (const cat of categories) {
    if (typeof cat.score === 'number' && Number.isFinite(cat.score)) {
      const clamped = Math.max(0, Math.min(100, cat.score));
      assessedScores.push(clamped);
    }
  }

  if (assessedScores.length === 0) {
    return {
      score: null,
      assessedCount: 0,
      totalCategories: categories.length,
    };
  }

  const sum = assessedScores.reduce((acc, value) => acc + value, 0);
  const average = Math.round((sum / assessedScores.length) * 100) / 100;

  return {
    score: average,
    assessedCount: assessedScores.length,
    totalCategories: categories.length,
  };
}

export function formatEvaluationScore(score: number | null): string {
  if (score === null || !Number.isFinite(score)) {
    return 'Awaiting analysis';
  }
  return score.toFixed(2);
}

export function buildUnassessedCategories(): EvaluationCategoryScore[] {
  return EVALUATION_CATEGORY_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    score: null,
    status: 'not-assessed',
    description: meta.description,
    reason: 'Run Analyze code to assess applicable categories.',
    linkedCategories: [...meta.linkedCategories],
    findingCount: 0,
  }));
}
