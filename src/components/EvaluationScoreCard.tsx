import { useState } from 'react';
import { ArrowUpRight, HelpCircle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  EvaluationCategoryKey,
  EvaluationCategoryScore,
  EvaluationCategoryStatus,
} from '../types/codelens';
import {
  computeEvaluationTotal,
  formatEvaluationScore,
  getCategoryStatus,
  getCategoryStatusLabel,
} from '../utils/evaluationScore';
import { ScoreRing } from './ScoreRing';

interface EvaluationScoreCardProps {
  categories: EvaluationCategoryScore[];
  band: string;
  explanation: string;
  formulaSummary?: string;
  activeEvalCategory?: EvaluationCategoryKey | null;
  onSelectCategory?: (category: EvaluationCategoryScore) => void;
}

function getStatusStyles(status: EvaluationCategoryStatus) {
  switch (status) {
    case 'strong':
      return {
        badge:
          'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300',
        scoreText: 'text-emerald-800 dark:text-emerald-300',
        track: 'bg-slate-200 dark:bg-slate-800',
        fill: 'bg-emerald-600 dark:bg-emerald-400',
      };
    case 'moderate':
      return {
        badge:
          'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
        scoreText: 'text-amber-800 dark:text-amber-300',
        track: 'bg-slate-200 dark:bg-slate-800',
        fill: 'bg-amber-600 dark:bg-amber-400',
      };
    case 'low':
      return {
        badge:
          'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300',
        scoreText: 'text-red-700 dark:text-red-300',
        track: 'border border-red-200 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30',
        fill: 'bg-red-600 dark:bg-red-400',
      };
    case 'not-assessed':
      return {
        badge:
          'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
        scoreText: 'text-slate-600 dark:text-slate-400',
        track:
          'border border-dashed border-slate-300 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900/50',
        fill: '',
      };
  }
}

export function EvaluationScoreCard({
  categories,
  band,
  explanation,
  formulaSummary,
  activeEvalCategory,
  onSelectCategory,
}: EvaluationScoreCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [openHelpKey, setOpenHelpKey] = useState<EvaluationCategoryKey | 'formula' | null>(null);

  // Always compute total deterministically in application code from assessed categories
  const computedTotal = computeEvaluationTotal(categories);
  const overallStatus = getCategoryStatus(computedTotal.score);
  const overallStyles = getStatusStyles(overallStatus);
  const formattedTotal = formatEvaluationScore(computedTotal.score);
  const unassessedCount = computedTotal.totalCategories - computedTotal.assessedCount;

  const defaultFormulaText =
    computedTotal.score === null
      ? 'Scores are calculated from the equal-weight average of assessed categories once analysis runs.'
      : `Average of ${computedTotal.assessedCount} assessed ${
          computedTotal.assessedCount === 1 ? 'category' : 'categories'
        } (${unassessedCount} not assessed excluded).`;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#0B0F17]/80">
      {/* Top Hero Overall Score */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
              AI Evaluation Score
            </h2>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${overallStyles.badge}`}
            >
              {computedTotal.score === null ? 'Awaiting analysis' : band}
            </span>
            <button
              type="button"
              aria-label="Explain how the total score is calculated"
              aria-expanded={openHelpKey === 'formula'}
              aria-controls="eval-formula-help"
              onClick={() => setOpenHelpKey((prev) => (prev === 'formula' ? null : 'formula'))}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            {computedTotal.score === null ? (
              <span className="font-display text-2xl font-bold tracking-tight text-slate-700 dark:text-slate-300">
                Awaiting analysis
              </span>
            ) : (
              <>
                <span
                  className={`font-display font-mono-tabular text-3xl font-bold leading-none tracking-tight ${overallStyles.scoreText}`}
                >
                  {formattedTotal}
                </span>
                <span className="font-mono-tabular text-sm font-medium text-slate-600 dark:text-slate-400">
                  / 100
                </span>
              </>
            )}
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {explanation}
          </p>
        </div>

        <ScoreRing score={computedTotal.score} />
      </div>

      {/* Formula disclosure (compact inline summary + expandable detail) */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <span>{formulaSummary || defaultFormulaText}</span>
        {computedTotal.score !== null && (
          <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
            {computedTotal.assessedCount} / {computedTotal.totalCategories} assessed
          </span>
        )}
      </div>

      {openHelpKey === 'formula' && (
        <p
          id="eval-formula-help"
          className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-[#101622] dark:text-slate-300"
        >
          Total = sum of assessed category scores divided by the number of assessed categories,
          rounded to two decimal places. Categories without relevant signals (such as tests or UI
          markup) are marked <span className="font-semibold">Not assessed</span> and excluded so
          they never count as 0.
        </p>
      )}

      {/* Responsive 2-column (1-column mobile) Category Breakdown */}
      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {categories.map((cat) => {
          const isAssessed = cat.score !== null;
          const status = getCategoryStatus(cat.score);
          const statusLabel = getCategoryStatusLabel(status);
          const styles = getStatusStyles(status);
          const isHelpOpen = openHelpKey === cat.key;
          const canOpenFindings = Boolean(
            onSelectCategory && cat.linkedCategories.length > 0 && cat.findingCount > 0,
          );
          const isActiveFilter = activeEvalCategory === cat.key;

          return (
            <div
              key={cat.key}
              className={`flex flex-col justify-between rounded-lg border p-3 transition-colors duration-150 ${
                isActiveFilter
                  ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/70 dark:bg-indigo-950/25'
                  : 'border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#101622]'
              }`}
            >
              <div>
                {/* Consistent header row: name + tooltip trigger on left, score + label on right */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {cat.label}
                    </span>
                    <button
                      type="button"
                      title={cat.description}
                      aria-label={`About ${cat.label}`}
                      aria-expanded={isHelpOpen}
                      aria-controls={`cat-help-${cat.key}`}
                      onClick={() => setOpenHelpKey((prev) => (prev === cat.key ? null : cat.key))}
                      className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAssessed && (
                      <span
                        className={`font-mono-tabular text-sm font-bold leading-none ${styles.scoreText}`}
                      >
                        {cat.score}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${styles.badge}`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Semantic progress bar */}
                <div
                  role="progressbar"
                  aria-label={`${cat.label} score`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  {...(isAssessed ? { 'aria-valuenow': cat.score as number } : {})}
                  aria-valuetext={
                    isAssessed ? `${cat.score} out of 100, ${statusLabel}` : 'Not assessed'
                  }
                  className={`mt-2.5 h-2 w-full overflow-hidden rounded-full ${styles.track}`}
                >
                  {isAssessed ? (
                    <motion.div
                      initial={prefersReducedMotion ? false : { width: 0 }}
                      animate={{
                        width: cat.score === 0 ? '4px' : `${cat.score}%`,
                      }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
                      }
                      className={`h-full rounded-full ${styles.fill}`}
                    />
                  ) : null}
                </div>
              </div>

              {/* Expandable tooltip / help description */}
              {isHelpOpen && (
                <p
                  id={`cat-help-${cat.key}`}
                  className="mt-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300"
                >
                  {cat.description}
                </p>
              )}

              {/* Footer reason + optional link to related findings */}
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="line-clamp-1" title={cat.reason}>
                  {cat.reason}
                </span>
                {canOpenFindings && (
                  <button
                    type="button"
                    aria-pressed={isActiveFilter}
                    onClick={() => onSelectCategory?.(cat)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap font-semibold text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-indigo-400"
                  >
                    <span>
                      {cat.findingCount} {cat.findingCount === 1 ? 'finding' : 'findings'}
                    </span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
