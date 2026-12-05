import type { SupportedLanguage } from '../src/types/codelens.ts';

export interface LanguageDetectionResult {
  detected: SupportedLanguage | 'unsupported';
  label: string;
  reason: string;
}

const EXTENSION_MAP: Record<string, { lang: SupportedLanguage | 'unsupported'; label: string }> = {
  py: { lang: 'python', label: 'Python' },
  js: { lang: 'javascript', label: 'JavaScript' },
  jsx: { lang: 'javascript', label: 'JavaScript (JSX)' },
  mjs: { lang: 'javascript', label: 'JavaScript (ESM)' },
  cjs: { lang: 'javascript', label: 'JavaScript (CJS)' },
  ts: { lang: 'typescript', label: 'TypeScript' },
  tsx: { lang: 'typescript', label: 'TypeScript (TSX)' },
  mts: { lang: 'typescript', label: 'TypeScript (ESM)' },
  cts: { lang: 'typescript', label: 'TypeScript (CJS)' },
  go: { lang: 'unsupported', label: 'Go' },
  rs: { lang: 'unsupported', label: 'Rust' },
  java: { lang: 'unsupported', label: 'Java' },
  rb: { lang: 'unsupported', label: 'Ruby' },
  php: { lang: 'unsupported', label: 'PHP' },
  c: { lang: 'unsupported', label: 'C' },
  h: { lang: 'unsupported', label: 'C/C++ Header' },
  cpp: { lang: 'unsupported', label: 'C++' },
  cc: { lang: 'unsupported', label: 'C++' },
  cs: { lang: 'unsupported', label: 'C#' },
  swift: { lang: 'unsupported', label: 'Swift' },
  kt: { lang: 'unsupported', label: 'Kotlin' },
  html: { lang: 'unsupported', label: 'HTML' },
  htm: { lang: 'unsupported', label: 'HTML' },
  css: { lang: 'unsupported', label: 'CSS' },
  sql: { lang: 'unsupported', label: 'SQL' },
  sh: { lang: 'unsupported', label: 'Shell script' },
  bash: { lang: 'unsupported', label: 'Shell script' },
  json: { lang: 'unsupported', label: 'JSON' },
  yaml: { lang: 'unsupported', label: 'YAML' },
  yml: { lang: 'unsupported', label: 'YAML' },
};

export function detectLanguage(code: string, filename?: string): LanguageDetectionResult {
  if (filename && filename.includes('.')) {
    const ext = filename.split('.').pop()?.toLowerCase() ?? '';
    const mapped = EXTENSION_MAP[ext];
    if (mapped) {
      if (mapped.lang === 'unsupported') {
        return {
          detected: 'unsupported',
          label: mapped.label,
          reason: `Detected ${mapped.label} (.${ext}) from file extension. CodeLens currently supports Python, JavaScript, and TypeScript only.`,
        };
      }
      return {
        detected: mapped.lang,
        label: mapped.label,
        reason: `Detected ${mapped.label} from .${ext} file extension.`,
      };
    }
  }

  const trimmed = code.trim();
  if (!trimmed) {
    return {
      detected: 'javascript',
      label: 'JavaScript',
      reason: 'Defaulted to JavaScript for empty input.',
    };
  }

  // Strong unsupported language signatures checked first
  if (/^\s*<\?php\b/m.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'PHP',
      reason: 'Detected PHP syntax (<?php). CodeLens currently supports Python, JavaScript, and TypeScript only.',
    };
  }
  if (/^\s*package\s+[a-z_][a-z0-9_]*\s*$/m.test(trimmed) && /\bfunc\s+[A-Za-z_]/m.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'Go',
      reason: 'Detected Go syntax (package / func). CodeLens currently supports Python, JavaScript, and TypeScript only.',
    };
  }
  if (/\bfn\s+main\s*\(|\blet\s+mut\b|\bprintln!\s*\(/m.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'Rust',
      reason: 'Detected Rust syntax (fn / let mut / println!). CodeLens currently supports Python, JavaScript, and TypeScript only.',
    };
  }
  if (/\bpublic\s+class\s+[A-Z]|\bSystem\.out\.println\s*\(/m.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'Java',
      reason: 'Detected Java syntax (public class / System.out). CodeLens currently supports Python, JavaScript, and TypeScript only.',
    };
  }
  if (/\b#include\s*<[^>]+>|\bstd::/m.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'C / C++',
      reason: 'Detected C/C++ preprocessor directives (#include). CodeLens currently supports Python, JavaScript, and TypeScript only.',
    };
  }
  if (/^\s*<!doctype\s+html/i.test(trimmed) || (/^\s*<html[\s>]/i.test(trimmed) && /<\/html>\s*$/i.test(trimmed))) {
    return {
      detected: 'unsupported',
      label: 'HTML',
      reason: 'Detected standalone HTML markup. CodeLens analyzes Python, JavaScript, and TypeScript source files.',
    };
  }
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(trimmed) && !/\b(const|let|def|function|import)\b/.test(trimmed)) {
    return {
      detected: 'unsupported',
      label: 'SQL',
      reason: 'Detected standalone SQL query. CodeLens analyzes Python, JavaScript, and TypeScript source files.',
    };
  }

  // Python signatures
  const pythonSignals = [
    /^\s*def\s+[a-zA-Z_][a-zA-Z0-9_]*\s*\([^)]*\)\s*(->\s*[^:]+)?\s*:/m,
    /^\s*async\s+def\s+[a-zA-Z_][a-zA-Z0-9_]*\s*\(/m,
    /^\s*class\s+[A-Z][a-zA-Z0-9_]*(\([^)]*\))?\s*:/m,
    /^\s*from\s+[a-zA-Z0-9_.]+\s+import\s+/m,
    /^\s*elif\s+.*:/m,
    /^\s*except(\s+[A-Za-z_][A-Za-z0-9_.]*(\s+as\s+[a-zA-Z_]\w*)?)?\s*:/m,
    /if\s+__name__\s*==\s*['"]__main__['"]\s*:/,
    /\bprint\s*\([^)]*\)/,
  ];
  const pythonScore = pythonSignals.reduce((acc, rx) => acc + (rx.test(trimmed) ? 1 : 0), 0);

  // TypeScript signatures
  const tsSignals = [
    /^\s*(export\s+)?(interface|type)\s+[A-Z][a-zA-Z0-9_]*/m,
    /^\s*(export\s+)?enum\s+[A-Z][a-zA-Z0-9_]*/m,
    /:\s*(string|number|boolean|unknown|never|void|Record<|Promise<|Array<)/,
    /\)\s*:\s*(string|number|boolean|void|Promise<|[A-Z][a-zA-Z0-9_]*)\s*\{/,
    /\bas\s+(const|string|number|unknown|[A-Z][a-zA-Z0-9_]*)/,
  ];
  const tsScore = tsSignals.reduce((acc, rx) => acc + (rx.test(trimmed) ? 1 : 0), 0);

  // JavaScript signatures
  const jsSignals = [
    /\b(const|let|var)\s+[a-zA-Z_$][\w$]*\s*=/,
    /\bfunction\s+[a-zA-Z_$][\w$]*\s*\(/,
    /=>\s*[{(a-zA-Z]/,
    /\bconsole\.(log|warn|error)\s*\(/,
    /\b(import\s+.+\s+from\s+['"]|export\s+(default|const|function)\b|require\s*\()/,
    /\bdocument\.(getElementById|querySelector)|window\./,
  ];
  const jsScore = jsSignals.reduce((acc, rx) => acc + (rx.test(trimmed) ? 1 : 0), 0);

  if (pythonScore >= 1 && pythonScore >= jsScore && tsScore === 0) {
    return {
      detected: 'python',
      label: 'Python',
      reason: 'Detected Python syntax patterns.',
    };
  }

  if (tsScore >= 1) {
    return {
      detected: 'typescript',
      label: 'TypeScript',
      reason: 'Detected TypeScript type annotations or declarations.',
    };
  }

  if (jsScore >= 1) {
    return {
      detected: 'javascript',
      label: 'JavaScript',
      reason: 'Detected JavaScript syntax patterns.',
    };
  }

  if (pythonScore >= 1) {
    return {
      detected: 'python',
      label: 'Python',
      reason: 'Detected Python syntax patterns.',
    };
  }

  // Fallback for short snippets: check indentation/colon style vs braces/semicolons
  if (/:\s*$/m.test(trimmed) && !/[{};]/.test(trimmed)) {
    return {
      detected: 'python',
      label: 'Python',
      reason: 'Detected colon-delimited block syntax typical of Python.',
    };
  }

  return {
    detected: 'javascript',
    label: 'JavaScript',
    reason: 'Defaulted to JavaScript when no language-specific markers were found.',
  };
}
