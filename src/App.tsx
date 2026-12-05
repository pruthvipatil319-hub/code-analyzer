import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCode2,
  Loader2,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { CodeEditor } from './components/CodeEditor';
import { Header } from './components/Header';
import { ResultsPanel } from './components/ResultsPanel';
import { SAMPLE_SNIPPETS } from './data/sampleSnippets';
import {
  AnalysisResponse,
  Finding,
  LanguageOption,
  ServerStatusResponse,
  SupportedLanguage,
} from './types/codelens';
import { computeEvaluationTotal, formatEvaluationScore } from './utils/evaluationScore';

const MAX_CLIENT_BYTES = 80_000;

function inferEditorHighlightLanguage(
  languageOption: LanguageOption,
  code: string,
  filename?: string,
  analysis?: AnalysisResponse | null,
): SupportedLanguage | 'unsupported' {
  if (languageOption !== 'auto') return languageOption;
  if (analysis && analysis.language) return analysis.language;
  if (filename) {
    const ext = filename.split('.').pop()?.toLowerCase();
    if (ext === 'py') return 'python';
    if (ext === 'ts' || ext === 'tsx' || ext === 'mts' || ext === 'cts') return 'typescript';
    if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs') return 'javascript';
  }
  if (/^\s*(def |from .+ import |import |elif |except)/m.test(code)) return 'python';
  if (/:\s*(string|number|boolean|unknown|Promise<)|^\s*(interface|type)\s+[A-Z]/m.test(code)) {
    return 'typescript';
  }
  return 'javascript';
}

export default function App() {
  const [isDark, setIsDark] = useState(true);
  const [code, setCode] = useState('');
  const [languageOption, setLanguageOption] = useState<LanguageOption>('auto');
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [sampleMenuId, setSampleMenuId] = useState<string>(SAMPLE_SNIPPETS[0].id);

  const [serverStatus, setServerStatus] = useState<ServerStatusResponse | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [activeRange, setActiveRange] = useState<{ start: number; end: number } | null>(null);
  const [jumpCounter, setJumpCounter] = useState(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    let active = true;
    fetch('/api/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerStatusResponse | null) => {
        if (active && data) {
          setServerStatus(data);
        }
      })
      .catch(() => {
        // Keep default local-only status if /api/status is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const editorLanguage = useMemo(
    () => inferEditorHighlightLanguage(languageOption, code, filename, analysis),
    [languageOption, code, filename, analysis],
  );

  const headerMode: 'local-only' | 'ai-assisted' =
    analysis?.analysisMode ?? (serverStatus?.aiConfigured ? 'ai-assisted' : 'local-only');

  const handleAnalyze = async () => {
    if (!code.trim()) {
      setErrorMessage('Paste source code, upload a file, or load a sample before analyzing.');
      return;
    }

    if (code.length > MAX_CLIENT_BYTES) {
      setErrorMessage(
        `Source code is ${code.length.toLocaleString()} characters, which exceeds the ${MAX_CLIENT_BYTES.toLocaleString()}-character limit.`,
      );
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setAppliedBanner(null);
    setSelectedFindingId(null);
    setActiveRange(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          language: languageOption,
          filename,
        }),
      });

      const payload = (await response.json()) as AnalysisResponse & { error?: string };
      if (!response.ok) {
        setAnalysis(null);
        setErrorMessage(payload.error || 'Analysis request failed. Please try again.');
        return;
      }

      setAnalysis(payload);
      if (!payload.supported) {
        setLiveAnnouncement(`Unsupported language detected: ${payload.detectedLanguageLabel}.`);
      } else {
        const computed = payload.qualityScore
          ? computeEvaluationTotal(payload.qualityScore.categories)
          : { score: null };
        const scoreLabel =
          computed.score === null
            ? 'Awaiting analysis'
            : `${formatEvaluationScore(computed.score)} out of 100`;
        setLiveAnnouncement(
          `Analysis complete for ${payload.detectedLanguageLabel}. AI Evaluation Score ${scoreLabel} with ${payload.findings.length} finding${payload.findings.length === 1 ? '' : 's'}.`,
        );
      }
    } catch {
      setAnalysis(null);
      setErrorMessage('Could not reach the CodeLens analysis server. Verify the server is running.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadSample = (snippetId?: string) => {
    const targetId = snippetId ?? sampleMenuId;
    const sample = SAMPLE_SNIPPETS.find((s) => s.id === targetId) ?? SAMPLE_SNIPPETS[0];
    setSampleMenuId(sample.id);
    setCode(sample.code);
    setLanguageOption(sample.language);
    setFilename(sample.filename);
    setAnalysis(null);
    setErrorMessage(null);
    setAppliedBanner(null);
    setSelectedFindingId(null);
    setActiveRange(null);
  };

  const processUploadedFile = async (file: File) => {
    if (file.size > MAX_CLIENT_BYTES) {
      setErrorMessage(
        `File "${file.name}" is ${(file.size / 1024).toFixed(1)} KB. Maximum supported file size is 80 KB.`,
      );
      return;
    }

    try {
      const text = await file.text();
      setCode(text);
      setFilename(file.name);
      setLanguageOption('auto');
      setAnalysis(null);
      setErrorMessage(null);
      setAppliedBanner(null);
      setSelectedFindingId(null);
      setActiveRange(null);
    } catch {
      setErrorMessage('Could not read the selected file.');
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedFile(file);
  };

  const handleClear = () => {
    setCode('');
    setFilename(undefined);
    setLanguageOption('auto');
    setAnalysis(null);
    setErrorMessage(null);
    setAppliedBanner(null);
    setSelectedFindingId(null);
    setActiveRange(null);
  };

  const handleSelectFinding = (finding: Finding) => {
    setSelectedFindingId(finding.id);
    setActiveRange({ start: finding.lineStart, end: finding.lineEnd });
    setJumpCounter((c) => c + 1);
    setLiveAnnouncement(`Highlighted line ${finding.lineStart}: ${finding.title}`);
  };

  const handleApplyImprovedCode = (improved: string) => {
    setCode(improved);
    setSelectedFindingId(null);
    setActiveRange(null);
    const msg = 'Applied suggested code to the editor. Select Analyze code to re-check.';
    setAppliedBanner(msg);
    setLiveAnnouncement(msg);
  };

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    if (appliedBanner) setAppliedBanner(null);
    if (errorMessage) setErrorMessage(null);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
        <a
          href="#main-editor"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-indigo-300"
        >
          Skip to source editor
        </a>

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        <Header
          mode={headerMode}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
        />

        <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left Pane: Source Code Editor & Controls */}
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Source code workbench"
              className="flex min-w-0 flex-col gap-3 lg:col-span-6"
            >
              {/* Editor Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800/90 dark:bg-[#101622] dark:shadow-black/30">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <label htmlFor="language-select" className="sr-only">
                    Language
                  </label>
                  <select
                    id="language-select"
                    value={languageOption}
                    onChange={(e) => {
                      setLanguageOption(e.target.value as LanguageOption);
                      setErrorMessage(null);
                    }}
                    className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  >
                    <option value="auto">
                      Auto-detect{analysis?.supported && languageOption === 'auto' ? ` (${analysis.detectedLanguageLabel})` : ''}
                    </option>
                    <option value="python">Python</option>
                    <option value="javascript">JavaScript</option>
                    <option value="typescript">TypeScript</option>
                  </select>

                  <input
                    ref={fileInputRef}
                    type="file"
                    tabIndex={-1}
                    aria-hidden="true"
                    accept=".py,.js,.jsx,.mjs,.cjs,.ts,.tsx,.mts,.cts,.txt,.go,.rs,.java,.rb,.php,.c,.cpp,.html,.css,.sql"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload file</span>
                  </button>

                  <div className="inline-flex max-w-full items-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                    <label htmlFor="sample-select" className="sr-only">
                      Sample code snippet
                    </label>
                    <select
                      id="sample-select"
                      value={sampleMenuId}
                      onChange={(e) => handleLoadSample(e.target.value)}
                      className="min-h-10 max-w-[165px] truncate bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {SAMPLE_SNIPPETS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleLoadSample()}
                      className="min-h-10 shrink-0 cursor-pointer whitespace-nowrap border-l border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-all duration-150 hover:bg-slate-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      Load sample
                    </button>
                  </div>
                </div>

                <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                  {code.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClear}
                      aria-label="Clear editor"
                      className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-all duration-150 hover:bg-slate-50 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={isAnalyzing || !code.trim()}
                    className="inline-flex min-h-10 flex-1 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-indigo-500 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Analyze code</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* File info & status strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{filename || 'Untitled snippet'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular whitespace-nowrap">
                    {code ? code.split(/\r?\n/).length : 0} lines
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular whitespace-nowrap">
                    {code.length.toLocaleString()} / {MAX_CLIENT_BYTES.toLocaleString()} chars
                  </span>
                </div>
                <span id="editor-shortcut-hint" className="hidden sm:inline">
                  Ctrl/Cmd + Enter to analyze
                </span>
              </div>

              <AnimatePresence>
                {appliedBanner && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3.5 py-2 text-xs font-medium text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-200"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span>{appliedBanner}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <CodeEditor
                code={code}
                onChange={handleCodeChange}
                language={editorLanguage}
                findings={analysis?.findings ?? []}
                activeRange={activeRange}
                jumpCounter={jumpCounter}
                isAnalyzing={isAnalyzing}
                onAnalyzeShortcut={handleAnalyze}
                onDropFile={processUploadedFile}
              />
            </motion.section>

            {/* Right Pane: Findings, Score & Improved Code */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.09, ease: [0.16, 1, 0.3, 1] }}
              className="min-w-0 lg:col-span-6"
            >
              <ResultsPanel
                code={code}
                analysis={analysis}
                isAnalyzing={isAnalyzing}
                errorMessage={errorMessage}
                selectedFindingId={selectedFindingId}
                onSelectFinding={handleSelectFinding}
                onApplyImprovedCode={handleApplyImprovedCode}
                onCopySuccess={() => setLiveAnnouncement('Copied improved code to clipboard.')}
              />
            </motion.div>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
