import { Cpu, Moon, Sparkles, Sun } from 'lucide-react';
import { motion } from 'motion/react';

interface HeaderProps {
  mode: 'local-only' | 'ai-assisted';
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({ mode, isDark, onToggleTheme }: HeaderProps) {
  const isAi = mode === 'ai-assisted';

  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800/90 dark:bg-[#0E1420]/95"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
          <span className="font-display shrink-0 whitespace-nowrap text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            CodeLens
          </span>
          <p className="truncate text-sm text-slate-600 dark:text-slate-400">
            Find syntax errors, bugs, and potential security risks in source code
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div
            aria-live="polite"
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
              isAi
                ? 'border-indigo-200 bg-indigo-50/80 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300'
            }`}
          >
            {isAi ? (
              <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            ) : (
              <Cpu className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" aria-hidden="true" />
            )}
            <span>{isAi ? 'AI-assisted' : 'Local analysis'}</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </motion.header>
  );
}
