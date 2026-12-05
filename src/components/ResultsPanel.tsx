import { KeyboardEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AnalysisResponse,
  Category,
  EvaluationCategoryKey,
  EvaluationCategoryScore,
  Finding,
  Severity,
} from '../types/codelens';
import {
  buildUnassessedCategories,
  EVALUATION_CATEGORY_META,
} from '../utils/evaluationScore';
import { EvaluationScoreCard } from './EvaluationScoreCard';
import {
  CATEGORY_LABELS,
  FindingCard,
  SEVERITY_LABELS,
  SEVERITY_ORDER,
  SeverityIcon,
} from './FindingCard';
import { ImprovedCodeView } from './ImprovedCodeView';

interface ResultsPanelProps {
  code: string;
  analysis: AnalysisResponse | null;
  isAnalyzing: boolean;
  errorMessage: string | null;
  selectedFindingId: string | null;
  onSelectFinding: (finding: Finding) => void;
  onApplyImprovedCode: (improvedCode: string) => void;
  onCopySuccess?: () => void;
}

export function ResultsPanel({
  code,
  analysis,
  isAnalyzing,
  errorMessage,
  selectedFindingId,
  onSelectFinding,
  onApplyImprovedCode,
  onCopySuccess,
}: ResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<'findings' | 'improved'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [evalCategoryFilter, setEvalCategoryFilter] = useState<EvaluationCategoryKey | null>(null);

  useEffect(() => {
    setEvalCategoryFilter(null);
    setSeverityFilter('all');
    setCategoryFilter('all');
  }, [analysis]);

  const unassessedCategories = useMemo(() => buildUnassessedCategories(), []);

  const activeEvalMeta = useMemo(
    () => EVALUATION_CATEGORY_META.find((m) => m.key === evalCategoryFilter) ?? null,
    [evalCategoryFilter],
  );

  const filteredFindings = useMemo(() => {
    if (!analysis?.findings) return [];
    return analysis.findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (activeEvalMeta && activeEvalMeta.linkedCategories.length > 0) {
        if (!activeEvalMeta.linkedCategories.includes(f.category)) return false;
      }
      return true;
    });
  }, [analysis, severityFilter, categoryFilter, activeEvalMeta]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = activeTab === 'findings' ? 'improved' : 'findings';
      setActiveTab(next);
      document.getElementById(`results-tab-${next}`)?.focus();
    }
  };

  const handleSelectEvalCategory = (cat: EvaluationCategoryScore) => {
    setActiveTab('findings');
    setSeverityFilter('all');
    if (evalCategoryFilter === cat.key) {
      setEvalCategoryFilter(null);
      setCategoryFilter('all');
      return;
    }
    setEvalCategoryFilter(cat.key);
    if (cat.linkedCategories.length === 1) {
      setCategoryFilter(cat.linkedCategories[0]);
    } else {
      setCategoryFilter('all');
    }
  };

  // Loading State
  if (isAnalyzing) {
    return (
      <section
        aria-label="Analysis results"
        aria-busy="true"
        className="flex h-full min-h-[400px] flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
      >
        <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Analyzing source code...
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Running language detection, syntax tree parsing, and category scoring checks.
              </p>
            </div>
          </div>
          <div
            role="progressbar"
            aria-label="Analyzing source code"
            aria-valuetext="In progress"
            className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          >
            <div className="animate-codelens-sweep h-full w-2/5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((row) => (
            <div
              key={row}
              className="rounded-lg border border-slate-200 p-4 dark:border-slate-800/80 dark:bg-[#0B0F17]/60"
            >
              <div className="h-3.5 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800/80" />
              <div className="mt-2.5 h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  // Error State
  if (errorMessage) {
    return (
      <section
        aria-label="Analysis results"
        role="alert"
        className="flex h-full min-h-[400px] flex-col justify-center rounded-xl border border-red-200 bg-white p-8 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-red-900/60 dark:bg-[#101622] dark:shadow-black/30"
      >
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-md text-center"
        >
          <AlertOctagon className="mx-auto h-8 w-8 text-red-700 dark:text-red-400" aria-hidden="true" />
          <h2 className="font-display mt-3 text-lg font-bold text-slate-900 dark:text-slate-50">
            Analysis could not complete
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {errorMessage}
          </p>
        </motion.div>
      </section>
    );
  }

  // Empty State (before first analysis)
  if (!analysis) {
    return (
      <section
        aria-label="Analysis results"
        className="flex h-full min-h-[400px] flex-col justify-between gap-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
      >
        <div className="space-y-4">
          <EvaluationScoreCard
            categories={unassessedCategories}
            band="Awaiting analysis"
            explanation="Paste code on the left, drop or upload a file, or load a sample snippet, then select Analyze code."
          />

          <div className="space-y-2.5 px-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">1. Syntax &amp; AST checks:</span>{' '}
              Uses Python&apos;s AST parser and a JS/TS compiler parser to locate syntax errors and structural bugs.
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">2. Static safety review:</span>{' '}
              Flags potential risks like hard-coded credentials, SQL string interpolation, unsafe HTML injection, and broad exception handlers.
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">3. Deterministic average:</span>{' '}
              Total score averages assessed categories only; categories marked Not assessed are excluded.
            </p>
          </div>
        </div>

        <p className="border-t border-slate-200 pt-3.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          Supported languages: Python, JavaScript, and TypeScript. Submitted code is analyzed statically and never executed.
        </p>
      </section>
    );
  }

  // Unsupported language state
  if (!analysis.supported) {
    return (
      <section
        aria-label="Analysis results"
        className="flex h-full min-h-[400px] flex-col justify-center rounded-xl border border-amber-200 bg-white p-8 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-amber-900/60 dark:bg-[#101622] dark:shadow-black/30"
      >
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-md text-center"
        >
          <FileWarning className="mx-auto h-8 w-8 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <h2 className="font-display mt-3 text-lg font-bold text-slate-900 dark:text-slate-50">
            Unsupported language: {analysis.detectedLanguageLabel}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {analysis.unsupportedReason}
          </p>
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
            If this snippet is actually Python, JavaScript, or TypeScript, choose that language explicitly in the editor selector and run Analyze code again.
          </p>
        </motion.div>
      </section>
    );
  }

  const score = analysis.qualityScore;
  const counts = score?.severityCounts;
  const hasActiveFilter =
    severityFilter !== 'all' || categoryFilter !== 'all' || evalCategoryFilter !== null;

  return (
    <section
      aria-label="Analysis results"
      className="flex h-full min-h-[400px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
    >
      {/* Top Evaluation Score & Category Breakdown */}
      <div className="border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          <p>
            <span>{analysis.detectedLanguageLabel}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-tabular">{analysis.lineCount} lines</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>
              {analysis.analysisMode === 'ai-assisted'
                ? 'AI-assisted + Local AST'
                : 'Local AST & static checks'}
            </span>
          </p>
        </div>

        {score && (
          <EvaluationScoreCard
            categories={score.categories}
            band={score.band}
            explanation={analysis.summary || score.explanation}
            formulaSummary={score.formulaSummary}
            activeEvalCategory={evalCategoryFilter}
            onSelectCategory={handleSelectEvalCategory}
          />
        )}

        {/* Severity count bar */}
        {counts && (
          <div
            role="group"
            aria-label="Filter findings by severity"
            className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-slate-200 pt-3.5 text-xs dark:border-slate-800"
          >
            {SEVERITY_ORDER.map((sev) => (
              <button
                key={sev}
                type="button"
                aria-pressed={severityFilter === sev}
                onClick={() => {
                  setActiveTab('findings');
                  setSeverityFilter((prev) => (prev === sev ? 'all' : sev));
                }}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                  severityFilter === sev
                    ? 'bg-indigo-50 font-semibold text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-500/40'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <SeverityIcon severity={sev} />
                <span>{SEVERITY_LABELS[sev]}:</span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                  {counts[sev]}
                </span>
              </button>
            ))}
          </div>
        )}

        {score && (
          <p className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
            {score.disclaimer}
          </p>
        )}

        {/* AI fallback notification if configured AI failed */}
        {analysis.aiStatus.fallbackReason && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{analysis.aiStatus.fallbackReason}</span>
          </div>
        )}

        {/* Findings / Improved Code Tabs with smooth indicator */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-3.5 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Result sections"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0F17]"
          >
            {(['findings', 'improved'] as const).map((tabKey) => {
              const isTabActive = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  id={`results-tab-${tabKey}`}
                  role="tab"
                  type="button"
                  aria-selected={isTabActive}
                  aria-controls={`results-tabpanel-${tabKey}`}
                  onClick={() => setActiveTab(tabKey)}
                  onKeyDown={handleTabKeyDown}
                  className={`relative min-h-9 cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                    isTabActive
                      ? 'text-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {isTabActive && (
                    <motion.span
                      layoutId="results-tab-indicator"
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                      className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-slate-800"
                    />
                  )}
                  <span className="relative z-10">
                    {tabKey === 'findings'
                      ? `Findings (${analysis.findings.length})`
                      : 'Improved Code'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab Body with smooth transition */}
      <AnimatePresence mode="wait">
        {activeTab === 'findings' ? (
          <motion.div
            key="tab-findings"
            id="results-tabpanel-findings"
            role="tabpanel"
            aria-labelledby="results-tab-findings"
            tabIndex={0}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col overflow-hidden focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-[#0B0F17]/60">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="filter-severity"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Severity
                </label>
                <select
                  id="filter-severity"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value as 'all' | Severity)}
                  className="min-h-9 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All severities</option>
                  {SEVERITY_ORDER.map((sev) => (
                    <option key={sev} value={sev}>
                      {SEVERITY_LABELS[sev]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="filter-category"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                <select
                  id="filter-category"
                  value={categoryFilter}
                  onChange={(e) => {
                    setEvalCategoryFilter(null);
                    setCategoryFilter(e.target.value as 'all' | Category);
                  }}
                  className="min-h-9 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All categories</option>
                  {(Object.keys(CATEGORY_LABELS) as Category[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              {activeEvalMeta && (
                <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200">
                  Section: {activeEvalMeta.label}
                </span>
              )}

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSeverityFilter('all');
                    setCategoryFilter('all');
                    setEvalCategoryFilter(null);
                  }}
                  className="min-h-9 cursor-pointer whitespace-nowrap text-xs font-medium text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-indigo-400"
                >
                  Clear filters
                </button>
              )}
            </div>

            {/* Scrollable findings list */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {analysis.findings.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-6 text-center dark:border-emerald-900/50 dark:bg-emerald-950/20">
                  <CheckCircle2
                    className="mx-auto h-7 w-7 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h3 className="font-display mt-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    No issues flagged
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Syntax parsing and static checks did not detect problems in this snippet. Remember to still verify business logic with unit tests.
                  </p>
                </div>
              ) : filteredFindings.length === 0 ? (
                <div className="rounded-lg border border-slate-200 p-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  No findings match the selected severity and category filters.
                </div>
              ) : (
                filteredFindings.map((finding, idx) => (
                  <FindingCard
                    key={finding.id}
                    finding={finding}
                    index={idx}
                    isSelected={selectedFindingId === finding.id}
                    onSelect={onSelectFinding}
                  />
                ))
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="tab-improved"
            id="results-tabpanel-improved"
            role="tabpanel"
            aria-labelledby="results-tab-improved"
            tabIndex={0}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col overflow-hidden focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <ImprovedCodeView
              originalCode={code}
              improvedCode={analysis.improvedCode}
              improvedCodeNote={analysis.improvedCodeNote}
              language={analysis.language}
              onApplyImprovedCode={onApplyImprovedCode}
              onCopySuccess={onCopySuccess}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
