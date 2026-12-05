import { useMemo, useState } from 'react';
import { Check, Code2, Copy, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import { SupportedLanguage } from '../types/codelens';
import { computeLineDiff } from '../utils/lineDiff';
import { highlightLineTokens } from '../utils/syntaxHighlight';

interface ImprovedCodeViewProps {
  originalCode: string;
  improvedCode: string | null;
  improvedCodeNote?: string;
  language: SupportedLanguage | 'unsupported';
  onApplyImprovedCode: (improvedCode: string) => void;
  onCopySuccess?: () => void;
}

export function ImprovedCodeView({
  originalCode,
  improvedCode,
  improvedCodeNote,
  language,
  onApplyImprovedCode,
  onCopySuccess,
}: ImprovedCodeViewProps) {
  const [viewMode, setViewMode] = useState<'diff' | 'code'>('diff');
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(false);

  const diffLines = useMemo(() => {
    if (!improvedCode) return [];
    return computeLineDiff(originalCode, improvedCode);
  }, [originalCode, improvedCode]);

  const handleCopy = async () => {
    if (!improvedCode) return;
    try {
      await navigator.clipboard.writeText(improvedCode);
      setCopied(true);
      onCopySuccess?.();
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleApply = () => {
    if (!improvedCode) return;
    onApplyImprovedCode(improvedCode);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 2200);
  };

  if (!improvedCode) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <Code2 className="h-7 w-7 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <h3 className="font-display mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
          No automated rewrite available
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {improvedCodeNote ||
            'Follow the specific fix suggestions in the Findings tab to update the code.'}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-[#0B0F17]/60">
        <div
          role="tablist"
          aria-label="Improved code display mode"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900"
        >
          {(['diff', 'code'] as const).map((viewKey) => {
            const active = viewMode === viewKey;
            return (
              <button
                key={viewKey}
                id={`improved-mode-tab-${viewKey}`}
                role="tab"
                type="button"
                aria-selected={active}
                aria-controls={`improved-mode-panel-${viewKey}`}
                onClick={() => setViewMode(viewKey)}
                className={`relative min-h-8 cursor-pointer whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                  active
                    ? 'text-slate-900 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="improved-view-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                    className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-slate-800"
                  />
                )}
                <span className="relative z-10">
                  {viewKey === 'diff' ? 'Before / After Diff' : 'Full Improved Code'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-indigo-500 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            {applied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Applied</span>
              </>
            ) : (
              <>
                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apply to editor</span>
              </>
            )}
          </button>
        </div>
      </div>

      {improvedCodeNote && (
        <p className="border-b border-slate-200 px-5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          {improvedCodeNote}
        </p>
      )}

      <div
        id={`improved-mode-panel-${viewMode}`}
        role="tabpanel"
        aria-labelledby={`improved-mode-tab-${viewMode}`}
        className="flex-1 overflow-auto bg-white dark:bg-[#080C14]"
      >
        {viewMode === 'diff' ? (
          <div className="font-mono-tabular min-w-0 text-xs leading-6">
            {diffLines.map((row, idx) => {
              let rowBg = '';
              let prefix = ' ';
              let prefixColor = 'text-slate-500 dark:text-slate-400';
              if (row.type === 'add') {
                rowBg = 'bg-emerald-50/80 dark:bg-emerald-950/35';
                prefix = '+';
                prefixColor = 'text-emerald-700 font-bold dark:text-emerald-400';
              } else if (row.type === 'remove') {
                rowBg = 'bg-red-50/80 dark:bg-red-950/35';
                prefix = '-';
                prefixColor = 'text-red-700 font-bold dark:text-red-400';
              }

              return (
                <div key={idx} className={`flex min-w-max whitespace-pre px-4 ${rowBg}`}>
                  <span className="w-8 shrink-0 select-none pr-2 text-right text-slate-500 dark:text-slate-400">
                    {row.oldLine ?? ''}
                  </span>
                  <span className="w-8 shrink-0 select-none pr-2 text-right text-slate-500 dark:text-slate-400">
                    {row.newLine ?? ''}
                  </span>
                  <span className={`w-5 shrink-0 select-none ${prefixColor}`}>{prefix}</span>
                  <span className="text-slate-800 dark:text-slate-200">{row.text || ' '}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <pre className="font-mono-tabular m-0 overflow-x-auto whitespace-pre p-4 text-xs leading-6 text-slate-800 dark:text-slate-200">
            {improvedCode.split(/\r?\n/).map((line, idx) => (
              <div key={idx} className="flex min-w-max">
                <span className="w-9 shrink-0 select-none pr-3 text-right text-slate-500 dark:text-slate-400">
                  {idx + 1}
                </span>
                <span>{highlightLineTokens(line, language)}</span>
              </div>
            ))}
          </pre>
        )}
      </div>
    </>
  );
}
