import { ReactNode } from 'react';
import { SupportedLanguage } from '../types/codelens';

const JS_TS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'from', 'function', 'if', 'implements', 'import',
  'in', 'instanceof', 'interface', 'let', 'new', 'null', 'of', 'private',
  'protected', 'public', 'readonly', 'return', 'static', 'super', 'switch',
  'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void',
  'while', 'with', 'yield', 'as',
]);

const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
  'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for',
  'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not',
  'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
]);

const TOKEN_REGEX =
  /(\/\/.*$|#.*$|`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/gm;

export function highlightLineTokens(
  line: string,
  language: SupportedLanguage | 'unsupported',
): ReactNode[] {
  if (!line) return ['\u00A0'];

  const isPython = language === 'python';
  const keywords = isPython ? PYTHON_KEYWORDS : JS_TS_KEYWORDS;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    const start = match.index;
    const token = match[0];

    if (start > lastIndex) {
      nodes.push(line.slice(lastIndex, start));
    }

    const isComment =
      (isPython && token.startsWith('#')) || (!isPython && token.startsWith('//'));

    if (isComment) {
      nodes.push(
        <span key={`c-${keyCounter++}`} className="text-slate-400 italic dark:text-slate-500">
          {token}
        </span>,
      );
      // Rest of line is comment
      lastIndex = start + token.length;
      break;
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith('`')
    ) {
      nodes.push(
        <span key={`s-${keyCounter++}`} className="text-emerald-700 dark:text-emerald-300">
          {token}
        </span>,
      );
    } else if (/^\d/.test(token)) {
      nodes.push(
        <span key={`n-${keyCounter++}`} className="text-amber-700 dark:text-amber-300">
          {token}
        </span>,
      );
    } else if (keywords.has(token)) {
      nodes.push(
        <span key={`k-${keyCounter++}`} className="font-medium text-indigo-700 dark:text-indigo-400">
          {token}
        </span>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : ['\u00A0'];
}
