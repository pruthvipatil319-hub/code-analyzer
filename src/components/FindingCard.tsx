import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Category, Finding, Severity } from '../types/codelens';

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

export const CATEGORY_LABELS: Record<Category, string> = {
  syntax: 'Syntax',
  security: 'Security',
  bug: 'Bug',
  reliability: 'Reliability',
  maintainability: 'Maintainability',
};

const SOURCE_LABELS: Record<Finding['source'], string> = {
  'local-ast': 'AST parser',
  'local-static': 'Static check',
  'ai-review': 'AI review',
};

export function SeverityIcon({ severity }: { severity: Severity }) {
  if (severity === 'critical') {
    return <AlertOctagon className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />;
  }
  if (severity === 'high') {
    return <ShieldAlert className="h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />;
  }
  if (severity === 'medium') {
    return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />;
  }
  if (severity === 'low') {
    return <Info className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" aria-hidden="true" />;
  }
  return <Info className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" aria-hidden="true" />;
}

interface FindingCardProps {
  finding: Finding;
  index: number;
  isSelected: boolean;
  onSelect: (finding: Finding) => void;
}

export function FindingCard({ finding, index, isSelected, onSelect }: FindingCardProps) {
  const lineText =
    finding.lineEnd > finding.lineStart
      ? `Lines ${finding.lineStart}–${finding.lineEnd}`
      : `Line ${finding.lineStart}`;

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.18,
        delay: Math.min(index * 0.035, 0.21),
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`rounded-lg border transition-all duration-150 ${
        isSelected
          ? 'border-indigo-500 bg-indigo-50/50 shadow-sm dark:border-indigo-500/80 dark:bg-indigo-950/30'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800/90 dark:bg-[#0B0F17]/75 dark:hover:border-slate-700'
      }`}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={() => onSelect(finding)}
        className="w-full cursor-pointer rounded-lg p-4 text-left transition-transform duration-150 active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-indigo-500"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5">
              <SeverityIcon severity={finding.severity} />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {finding.title}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {lineText}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{SEVERITY_LABELS[finding.severity]}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{CATEGORY_LABELS[finding.category]}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{SOURCE_LABELS[finding.source]}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{finding.confidence} confidence</span>
                {finding.isPotentialRisk && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-medium text-amber-800 dark:text-amber-300">
                      Potential risk
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-indigo-700 dark:text-indigo-400">
            <span>Jump</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-3.5 space-y-2.5 border-t border-slate-200/80 pt-3 text-xs leading-relaxed dark:border-slate-800/80">
          <p className="text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              What&apos;s happening:{' '}
            </span>
            {finding.explanation}
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Why it matters:{' '}
            </span>
            {finding.whyItMatters}
          </p>
          <p className="text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-indigo-800 dark:text-indigo-400">
              Suggested fix:{' '}
            </span>
            {finding.suggestedFix}
          </p>
        </div>
      </button>
    </motion.article>
  );
}
