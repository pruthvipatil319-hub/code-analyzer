import { DragEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Finding, Severity, SupportedLanguage } from '../types/codelens';
import { highlightLineTokens } from '../utils/syntaxHighlight';

interface CodeEditorProps {
  code: string;
  onChange: (nextCode: string) => void;
  language: SupportedLanguage | 'unsupported';
  findings: Finding[];
  activeRange: { start: number; end: number } | null;
  jumpCounter: number;
  isAnalyzing: boolean;
  onAnalyzeShortcut: () => void;
  onDropFile: (file: File) => void;
}

const LINE_HEIGHT_PX = 22;
const PADDING_TOP_PX = 14;

const SEVERITY_PRIORITY: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export function CodeEditor({
  code,
  onChange,
  language,
  findings,
  activeRange,
  jumpCounter,
  isAnalyzing,
  onAnalyzeShortcut,
  onDropFile,
}: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);

  const [isDragOver, setIsDragOver] = useState(false);

  const lines = useMemo(() => code.split(/\r?\n/), [code]);

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, Severity>();
    for (const f of findings) {
      for (let ln = f.lineStart; ln <= f.lineEnd; ln += 1) {
        const existing = map.get(ln);
        if (!existing || SEVERITY_PRIORITY[f.severity] > SEVERITY_PRIORITY[existing]) {
          map.set(ln, f.severity);
        }
      }
    }
    return map;
  }, [findings]);

  // Synchronize scroll across textarea, highlight pre, and line-number gutter
  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  // Scroll to highlighted finding line when user clicks a finding
  useEffect(() => {
    if (!activeRange || !textareaRef.current) return;
    const ta = textareaRef.current;
    const targetTop = Math.max(0, (activeRange.start - 3) * LINE_HEIGHT_PX);
    ta.scrollTo({ top: targetTop, behavior: 'smooth' });
    if (highlightRef.current) {
      highlightRef.current.scrollTop = targetTop;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = targetTop;
    }
  }, [activeRange, jumpCounter]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onAnalyzeShortcut();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const updated = `${code.slice(0, start)}  ${code.slice(end)}`;
      onChange(updated);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
      });
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      onDropFile(file);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex h-[400px] w-full overflow-hidden rounded-xl border bg-white shadow-sm transition-colors duration-150 sm:h-[480px] lg:h-[580px] dark:bg-[#080C14] dark:shadow-black/30 ${
        isDragOver
          ? 'border-indigo-500 ring-2 ring-indigo-500/30'
          : 'border-slate-200 focus-within:border-indigo-400 dark:border-slate-800 dark:focus-within:border-indigo-500/70'
      }`}
    >
      {/* Subtle analysis progress sweep along top edge */}
      <AnimatePresence>
        {isAnalyzing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 left-0 z-20 h-[2px] overflow-hidden bg-indigo-500/15"
          >
            <div className="animate-codelens-sweep h-full w-2/5 rounded-full bg-indigo-500 dark:bg-indigo-400" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Drag-and-drop file upload overlay */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-50/90 p-6 backdrop-blur-[2px] dark:bg-[#0B0F17]/90"
          >
            <div className="flex flex-col items-center rounded-xl border border-dashed border-indigo-400 bg-white/95 px-8 py-7 text-center shadow-sm dark:border-indigo-500/70 dark:bg-[#101622]/95">
              <Upload className="h-6 w-6 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <p className="font-display mt-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                Drop source file to inspect
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Supports Python, JavaScript, and TypeScript (up to 80 KB)
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="font-mono-tabular w-12 shrink-0 select-none overflow-hidden border-r border-slate-200 bg-slate-50/90 text-right text-xs text-slate-500 sm:w-13 dark:border-slate-800/90 dark:bg-[#0B101B] dark:text-slate-400"
        style={{ paddingTop: `${PADDING_TOP_PX}px`, paddingBottom: '14px' }}
      >
        {lines.map((_, idx) => {
          const lineNumber = idx + 1;
          const isSelected =
            activeRange !== null &&
            lineNumber >= activeRange.start &&
            lineNumber <= activeRange.end;
          const sev = lineSeverityMap.get(lineNumber);

          let markerColor = '';
          if (sev === 'critical') markerColor = 'bg-red-600 dark:bg-red-400';
          else if (sev === 'high') markerColor = 'bg-orange-600 dark:bg-orange-400';
          else if (sev === 'medium') markerColor = 'bg-amber-500 dark:bg-amber-400';
          else if (sev === 'low') markerColor = 'bg-blue-600 dark:bg-blue-400';
          else if (sev === 'info') markerColor = 'bg-slate-400 dark:bg-slate-500';

          return (
            <div
              key={lineNumber}
              style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
              className={`flex items-center justify-end gap-1.5 pr-2.5 pl-1 transition-colors duration-150 ${
                isSelected
                  ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : ''
              }`}
            >
              {sev ? (
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${markerColor}`} />
              ) : null}
              <span>{lineNumber}</span>
            </div>
          );
        })}
      </div>

      {/* Synchronized highlight layer + interactive textarea */}
      <div className="relative flex-1 overflow-hidden">
        <pre
          ref={highlightRef}
          aria-hidden="true"
          className="font-mono-tabular pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre px-4 text-[13.5px] text-slate-800 dark:text-slate-200"
          style={{
            paddingTop: `${PADDING_TOP_PX}px`,
            paddingBottom: '14px',
            lineHeight: `${LINE_HEIGHT_PX}px`,
            tabSize: 2,
          }}
        >
          {lines.map((line, idx) => {
            const lineNumber = idx + 1;
            const isSelected =
              activeRange !== null &&
              lineNumber >= activeRange.start &&
              lineNumber <= activeRange.end;
            const sev = lineSeverityMap.get(lineNumber);

            let lineBg = '';
            if (isSelected) {
              lineBg = 'animate-line-flash bg-indigo-500/15 dark:bg-indigo-500/15';
            } else if (sev === 'critical') {
              lineBg = 'bg-red-50/75 dark:bg-red-950/25';
            } else if (sev === 'high') {
              lineBg = 'bg-orange-50/60 dark:bg-orange-950/20';
            }

            return (
              <div
                key={isSelected ? `${lineNumber}-${jumpCounter}` : lineNumber}
                style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
                className={`-mx-4 px-4 transition-colors duration-150 ${lineBg}`}
              >
                {highlightLineTokens(line, language)}
              </div>
            );
          })}
        </pre>

        <textarea
          id="main-editor"
          ref={textareaRef}
          aria-label="Source code editor"
          aria-multiline="true"
          aria-describedby="editor-shortcut-hint"
          value={code}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          placeholder="Paste Python, JavaScript, or TypeScript source code here, drop a file, or load a sample..."
          className="font-mono-tabular relative z-10 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent px-4 text-[13.5px] text-transparent caret-slate-900 placeholder:text-slate-500 focus:outline-none dark:caret-indigo-300 dark:placeholder:text-slate-400"
          style={{
            paddingTop: `${PADDING_TOP_PX}px`,
            paddingBottom: '14px',
            lineHeight: `${LINE_HEIGHT_PX}px`,
            tabSize: 2,
          }}
        />
      </div>
    </div>
  );
}
