import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  FileWarning,
  Info,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AnalysisResponse,
  Category,
  Finding,
  Severity,
} from '../types/codelens';
import { computeLineDiff } from '../utils/lineDiff';
import { highlightLineTokens } from '../utils/syntaxHighlight';
import { ScoreRing } from './ScoreRing';

interface ResultsPanelProps {
  code: string;
  analysis: AnalysisResponse | null;
  isAnalyzing: boolean;
  errorMessage: string | null;
  selectedFindingId: string | null;
  onSelectFinding: (finding: Finding) => void;
  onApplyImprovedCode: (improvedCode: string) => void;
}

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

const SEVERITY_LABELS: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

const CATEGORY_LABELS: Record<Category, string> = {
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

function SeverityIcon({ severity }: { severity: Severity }) {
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
  return <Info className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />;
}

export function ResultsPanel({
  code,
  analysis,
  isAnalyzing,
  errorMessage,
  selectedFindingId,
  onSelectFinding,
  onApplyImprovedCode,
}: ResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<'findings' | 'improved'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [improvedViewMode, setImprovedViewMode] = useState<'diff' | 'code'>('diff');
  const [copiedImproved, setCopiedImproved] = useState(false);
  const [appliedImproved, setAppliedImproved] = useState(false);

  const filteredFindings = useMemo(() => {
    if (!analysis?.findings) return [];
    return analysis.findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      return true;
    });
  }, [analysis, severityFilter, categoryFilter]);

  const diffLines = useMemo(() => {
    if (!analysis?.improvedCode) return [];
    return computeLineDiff(code, analysis.improvedCode);
  }, [code, analysis?.improvedCode]);

  const handleCopyImproved = async () => {
    if (!analysis?.improvedCode) return;
    try {
      await navigator.clipboard.writeText(analysis.improvedCode);
      setCopiedImproved(true);
      window.setTimeout(() => setCopiedImproved(false), 2000);
    } catch {
      setCopiedImproved(false);
    }
  };

  const handleApplyClick = () => {
    if (!analysis?.improvedCode) return;
    onApplyImprovedCode(analysis.improvedCode);
    setAppliedImproved(true);
    window.setTimeout(() => setAppliedImproved(false), 2200);
  };

  // Loading State
  if (isAnalyzing) {
    return (
      <section
        aria-label="Analysis results"
        className="flex h-full min-h-[400px] flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
      >
        <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Analyzing source code...
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Running language detection, syntax tree parsing, and static safety checks.
              </p>
            </div>
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="animate-codelens-sweep h-full w-2/5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="rounded-lg border border-slate-200 p-4 dark:border-slate-800/80 dark:bg-[#0B0F17]/60"
            >
              <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="mt-2.5 h-3 w-5/6 rounded bg-slate-100 dark:bg-slate-800/80" />
              <div className="mt-2 h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800/60" />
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
        className="flex h-full min-h-[400px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
      >
        <div>
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                Review Summary
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Ready for inspection
              </p>
            </div>
            <div className="flex h-[68px] w-[68px] items-center justify-center rounded-full border-4 border-slate-200 text-center dark:border-slate-800">
              <span className="font-display font-mono-tabular text-sm font-bold text-slate-400 dark:text-slate-600">
                --
              </span>
            </div>
          </div>

          <div className="mt-7 space-y-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                How CodeLens reviews your code
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Paste code on the left, drop or upload a file, or load a sample snippet, then
                select <span className="font-semibold text-slate-900 dark:text-slate-100">Analyze code</span>.
              </p>
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <p>
                <span className="font-semibold text-slate-900 dark:text-slate-200">1. Syntax &amp; AST checks:</span>{' '}
                Uses Python&apos;s AST parser and a JS/TS compiler parser to locate syntax errors and structural bugs.
              </p>
              <p>
                <span className="font-semibold text-slate-900 dark:text-slate-200">2. Static safety review:</span>{' '}
                Flags potential risks like hard-coded credentials, SQL string interpolation, unsafe HTML injection, and broad exception handlers.
              </p>
              <p>
                <span className="font-semibold text-slate-900 dark:text-slate-200">3. Deterministic 0–100 score:</span>{' '}
                Calculated strictly from reported findings so you can track fixes as you edit.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-500">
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
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-500">
            If this snippet is actually Python, JavaScript, or TypeScript, choose that language explicitly in the editor selector and run Analyze code again.
          </p>
        </motion.div>
      </section>
    );
  }

  const score = analysis.qualityScore;
  const counts = score?.severityCounts;

  return (
    <section
      aria-label="Analysis results"
      className="flex h-full min-h-[400px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:min-h-[480px] lg:min-h-[580px] dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30"
    >
      {/* Top Tabs + Score Header */}
      <div className="border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{analysis.detectedLanguageLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular">{analysis.lineCount} lines</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{analysis.analysisMode === 'ai-assisted' ? 'AI-assisted + Local AST' : 'Local AST & static checks'}</span>
            </p>
            <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">
              {score?.band ?? 'Analysis complete'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {analysis.summary}
            </p>
          </div>

          {score && (
            <div className="flex shrink-0 flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
              <ScoreRing score={score.score} />
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Quality Score
              </span>
            </div>
          )}
        </div>

        {/* Severity count bar */}
        {counts && (
          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-slate-200 pt-3.5 text-xs dark:border-slate-800">
            {SEVERITY_ORDER.map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => {
                  setActiveTab('findings');
                  setSeverityFilter((prev) => (prev === sev ? 'all' : sev));
                }}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                  severityFilter === sev
                    ? 'bg-indigo-50 font-semibold text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-500/40'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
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
          <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-500">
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
                  role="tab"
                  type="button"
                  aria-selected={isTabActive}
                  onClick={() => setActiveTab(tabKey)}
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
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col overflow-hidden"
          >
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-[#0B0F17]/60">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="filter-severity"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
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
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Category
                </label>
                <select
                  id="filter-category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'all' | Category)}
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

              {(severityFilter !== 'all' || categoryFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSeverityFilter('all');
                    setCategoryFilter('all');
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
                filteredFindings.map((finding, idx) => {
                  const isSelected = selectedFindingId === finding.id;
                  const lineText =
                    finding.lineEnd > finding.lineStart
                      ? `Lines ${finding.lineStart}–${finding.lineEnd}`
                      : `Line ${finding.lineStart}`;

                  return (
                    <motion.article
                      key={finding.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.18,
                        delay: Math.min(idx * 0.035, 0.21),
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
                        onClick={() => onSelectFinding(finding)}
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
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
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
                                    <span className="font-medium text-amber-700 dark:text-amber-400">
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
                })
              )}
            </div>
          </motion.div>
        ) : (
          /* Improved Code & Diff View */
          <motion.div
            key="tab-improved"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col overflow-hidden"
          >
            {!analysis.improvedCode ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <Code2 className="h-7 w-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                <h3 className="font-display mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                  No automated rewrite available
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {analysis.improvedCodeNote ||
                    'Follow the specific fix suggestions in the Findings tab to update the code.'}
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
                    {(['diff', 'code'] as const).map((viewKey) => {
                      const active = improvedViewMode === viewKey;
                      return (
                        <button
                          key={viewKey}
                          type="button"
                          onClick={() => setImprovedViewMode(viewKey)}
                          className={`relative min-h-8 cursor-pointer whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                            active
                              ? 'text-slate-900 dark:text-slate-50'
                              : 'text-slate-600 dark:text-slate-400'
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
                      onClick={handleCopyImproved}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedImproved ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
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
                      onClick={handleApplyClick}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-indigo-500 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                    >
                      {appliedImproved ? (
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

                {analysis.improvedCodeNote && (
                  <p className="border-b border-slate-200 px-5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    {analysis.improvedCodeNote}
                  </p>
                )}

                <div className="flex-1 overflow-auto bg-white dark:bg-[#080C14]">
                  {improvedViewMode === 'diff' ? (
                    <div className="font-mono-tabular min-w-0 text-xs leading-6">
                      {diffLines.map((row, idx) => {
                        let rowBg = '';
                        let prefix = ' ';
                        let prefixColor = 'text-slate-400 dark:text-slate-600';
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
                          <div
                            key={idx}
                            className={`flex min-w-max whitespace-pre px-4 ${rowBg}`}
                          >
                            <span className="w-8 shrink-0 select-none pr-2 text-right text-slate-400 dark:text-slate-600">
                              {row.oldLine ?? ''}
                            </span>
                            <span className="w-8 shrink-0 select-none pr-2 text-right text-slate-400 dark:text-slate-600">
                              {row.newLine ?? ''}
                            </span>
                            <span className={`w-5 shrink-0 select-none ${prefixColor}`}>
                              {prefix}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {row.text || ' '}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <pre className="font-mono-tabular m-0 overflow-x-auto whitespace-pre p-4 text-xs leading-6 text-slate-800 dark:text-slate-200">
                      {analysis.improvedCode.split(/\r?\n/).map((line, idx) => (
                        <div key={idx} className="flex min-w-max">
                          <span className="w-9 shrink-0 select-none pr-3 text-right text-slate-400 dark:text-slate-600">
                            {idx + 1}
                          </span>
                          <span>{highlightLineTokens(line, analysis.language)}</span>
                        </div>
                      ))}
                    </pre>
                  )}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
