import { parse, type ParserOptions } from '@babel/parser';
import type { Finding } from '../src/types/codelens.ts';

interface BabelLoc {
  start: { line: number; column: number };
  end: { line: number; column: number };
}

interface AstNode {
  type: string;
  loc?: BabelLoc | null;
  [key: string]: unknown;
}

const SECRET_NAME_RE =
  /(secret|password|passwd|pwd|api_?key|auth_?token|access_?token|private_?key|client_?secret|jwt_?secret)/i;
const SAFE_NAME_SUFFIX_RE =
  /(hash|hashed|input|label|error|msg|message|prompt|field|hint|length|min|max|header|name|env|var|placeholder)/i;
const PLACEHOLDER_RE =
  /^(changeme|replace|your[_-]|my[_-]|example|sample|dummy|test|placeholder|\*+|x+|todo|<.*>)$/i;

function isLikelyPlaceholder(value: string): boolean {
  const s = value.trim();
  if (s.length < 8) return true;
  if (PLACEHOLDER_RE.test(s)) return true;
  if (/^(MY_|YOUR_|ENV_|\$\{|{{)/.test(s)) return true;
  if (s.includes(' ') && s.split(/\s+/).length >= 3) return true;
  return false;
}

function getMemberChain(node: AstNode | null | undefined): string {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'Identifier') return String(node.name ?? '');
  if (node.type === 'ThisExpression') return 'this';
  if (node.type === 'MemberExpression') {
    const obj = getMemberChain(node.object as AstNode);
    const propNode = node.property as AstNode | undefined;
    const prop =
      propNode && propNode.type === 'Identifier'
        ? String(propNode.name ?? '')
        : propNode && propNode.type === 'StringLiteral'
          ? String(propNode.value ?? '')
          : '';
    return obj && prop ? `${obj}.${prop}` : prop || obj;
  }
  return '';
}

function isDynamicSqlExpr(node: AstNode | null | undefined): boolean {
  if (!node) return false;
  if (node.type === 'TemplateLiteral') {
    const expressions = node.expressions as unknown[] | undefined;
    return Array.isArray(expressions) && expressions.length > 0;
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return true;
  }
  return false;
}

function getLineRange(node: AstNode): { lineStart: number; lineEnd: number; column?: number } {
  const lineStart = node.loc?.start?.line ?? 1;
  const lineEnd = node.loc?.end?.line ?? lineStart;
  const column = typeof node.loc?.start?.column === 'number' ? node.loc.start.column + 1 : undefined;
  return { lineStart, lineEnd, column };
}

export function analyzeJsTsCode(
  code: string,
  language: 'javascript' | 'typescript',
  filename?: string,
): { findings: Finding[]; syntaxErrorCount: number } {
  const findings: Finding[] = [];
  let idSeq = 0;
  const nextId = (prefix: string) => `${language === 'typescript' ? 'ts' : 'js'}-${prefix}-${++idSeq}`;

  const isTsx = Boolean(filename && filename.toLowerCase().endsWith('.tsx'));
  const plugins: ParserOptions['plugins'] =
    language === 'typescript'
      ? isTsx
        ? ['typescript', 'jsx']
        : ['typescript']
      : ['jsx'];

  let ast: ReturnType<typeof parse> | null = null;
  try {
    ast = parse(code, {
      sourceType: 'unambiguous',
      plugins,
      errorRecovery: true,
    });
  } catch (err) {
    // If TS failed without JSX, retry once with JSX enabled in case user pasted TSX
    if (language === 'typescript' && !isTsx) {
      try {
        ast = parse(code, {
          sourceType: 'unambiguous',
          plugins: ['typescript', 'jsx'],
          errorRecovery: true,
        });
      } catch (tsxErr) {
        const parseErr = tsxErr as { message?: string; loc?: { line?: number; column?: number } };
        const line = parseErr.loc?.line ?? 1;
        const col = typeof parseErr.loc?.column === 'number' ? parseErr.loc.column + 1 : 1;
        findings.push({
          id: nextId('syntax'),
          source: 'local-ast',
          title: 'Syntax error prevented parsing',
          category: 'syntax',
          severity: 'critical',
          lineStart: line,
          lineEnd: line,
          column: col,
          explanation: `The parser stopped at line ${line}, column ${col}: ${parseErr.message ?? 'Unexpected token'}.`,
          whyItMatters: 'Code with syntax errors will fail to compile or run.',
          suggestedFix: 'Check brackets, parentheses, semicolons, or type annotations around the highlighted line.',
          confidence: 'high',
          isPotentialRisk: false,
        });
        return { findings, syntaxErrorCount: 1 };
      }
    } else {
      const parseErr = err as { message?: string; loc?: { line?: number; column?: number } };
      const line = parseErr.loc?.line ?? 1;
      const col = typeof parseErr.loc?.column === 'number' ? parseErr.loc.column + 1 : 1;
      findings.push({
        id: nextId('syntax'),
        source: 'local-ast',
        title: 'Syntax error prevented parsing',
        category: 'syntax',
        severity: 'critical',
        lineStart: line,
        lineEnd: line,
        column: col,
        explanation: `The parser stopped at line ${line}, column ${col}: ${parseErr.message ?? 'Unexpected token'}.`,
        whyItMatters: 'Code with syntax errors will fail to compile or run.',
        suggestedFix: 'Check brackets, quotes, commas, or expression structure near this line.',
        confidence: 'high',
        isPotentialRisk: false,
      });
      return { findings, syntaxErrorCount: 1 };
    }
  }

  let syntaxErrorCount = 0;
  const rawErrors = (ast as unknown as { errors?: Array<{ message?: string; loc?: { line?: number; column?: number } }> }).errors;
  if (Array.isArray(rawErrors) && rawErrors.length > 0) {
    for (const err of rawErrors.slice(0, 6)) {
      syntaxErrorCount += 1;
      const line = err.loc?.line ?? 1;
      const col = typeof err.loc?.column === 'number' ? err.loc.column + 1 : undefined;
      const cleanMessage = (err.message ?? 'Unexpected syntax').replace(/\s*\(\d+:\d+\)\s*$/, '');
      findings.push({
        id: nextId('syntax'),
        source: 'local-ast',
        title: `Syntax error: ${cleanMessage}`,
        category: 'syntax',
        severity: 'critical',
        lineStart: line,
        lineEnd: line,
        column: col,
        explanation: `The ${language === 'typescript' ? 'TypeScript' : 'JavaScript'} parser reported a syntax error on line ${line}: ${cleanMessage}.`,
        whyItMatters: 'Syntax errors prevent bundling, type checking, or runtime execution.',
        suggestedFix: 'Fix the malformed statement, missing delimiter, or typo at the highlighted line.',
        confidence: 'high',
        isPotentialRisk: false,
      });
    }
  }

  const dynamicSqlVars = new Set<string>();

  const visit = (node: unknown, tryDepth: number): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, tryDepth);
      return;
    }

    const n = node as AstNode;
    if (typeof n.type !== 'string') return;

    const { lineStart, lineEnd, column } = getLineRange(n);
    const nextTryDepth = n.type === 'TryStatement' ? tryDepth + 1 : tryDepth;

    // 1. Variable declarations: hard-coded secrets & legacy var
    if (n.type === 'VariableDeclaration' && n.kind === 'var') {
      findings.push({
        id: nextId('var'),
        source: 'local-ast',
        title: "Use 'const' or 'let' instead of 'var'",
        category: 'maintainability',
        severity: 'low',
        lineStart,
        lineEnd,
        column,
        explanation: "'var' is function-scoped and hoisted, which often causes subtle bugs inside loops and blocks.",
        whyItMatters: 'Block-scoped const and let make variable lifetimes explicit and prevent accidental redeclaration.',
        suggestedFix: "Replace 'var' with 'const' (if never reassigned) or 'let'.",
        confidence: 'high',
        isPotentialRisk: false,
      });
    }

    if (n.type === 'VariableDeclarator') {
      const idNode = n.id as AstNode | undefined;
      const initNode = n.init as AstNode | undefined;
      if (idNode?.type === 'Identifier' && initNode) {
        const varName = String(idNode.name ?? '');
        if (isDynamicSqlExpr(initNode)) {
          dynamicSqlVars.add(varName);
        }
        if (initNode.type === 'StringLiteral') {
          const strVal = String(initNode.value ?? '');
          if (SECRET_NAME_RE.test(varName) && !SAFE_NAME_SUFFIX_RE.test(varName) && !isLikelyPlaceholder(strVal)) {
            findings.push({
              id: nextId('secret'),
              source: 'local-static',
              title: `Potential hard-coded credential in '${varName}'`,
              category: 'security',
              severity: 'high',
              lineStart,
              lineEnd,
              column,
              explanation: `The variable '${varName}' is assigned a literal string that looks like a secret or API key.`,
              whyItMatters: 'Hard-coded secrets in source code can be exposed in version control or client bundles.',
              suggestedFix: 'Move credentials to server-side environment variables (process.env) or a secrets manager.',
              confidence: 'medium',
              isPotentialRisk: true,
            });
          }
        }
      }
    }

    if (n.type === 'ObjectProperty') {
      const keyNode = n.key as AstNode | undefined;
      const valNode = n.value as AstNode | undefined;
      const keyName =
        keyNode?.type === 'Identifier'
          ? String(keyNode.name ?? '')
          : keyNode?.type === 'StringLiteral'
            ? String(keyNode.value ?? '')
            : '';
      if (keyName && valNode?.type === 'StringLiteral') {
        const strVal = String(valNode.value ?? '');
        if (SECRET_NAME_RE.test(keyName) && !SAFE_NAME_SUFFIX_RE.test(keyName) && !isLikelyPlaceholder(strVal)) {
          findings.push({
            id: nextId('secret-prop'),
            source: 'local-static',
            title: `Potential hard-coded credential in property '${keyName}'`,
            category: 'security',
            severity: 'high',
            lineStart,
            lineEnd,
            column,
            explanation: `The property '${keyName}' holds a literal string that resembles a credential or token.`,
            whyItMatters: 'Embedding credentials directly in configuration objects risks accidental exposure.',
            suggestedFix: 'Load this value from process.env or secure runtime configuration instead.',
            confidence: 'medium',
            isPotentialRisk: true,
          });
        }
      }
    }

    // 2. HTML injection / risky location assignments
    if (n.type === 'AssignmentExpression') {
      const chain = getMemberChain(n.left as AstNode);
      const prop = chain.split('.').pop() ?? '';
      if (prop === 'innerHTML' || prop === 'outerHTML') {
        const right = n.right as AstNode | undefined;
        const isStaticLiteral = right?.type === 'StringLiteral';
        if (!isStaticLiteral) {
          findings.push({
            id: nextId('xss'),
            source: 'local-static',
            title: `Unsafe HTML injection via '.${prop}'`,
            category: 'security',
            severity: 'high',
            lineStart,
            lineEnd,
            column,
            explanation: `Assigning dynamic values to '.${prop}' parses the string as live HTML markup.`,
            whyItMatters: 'If untrusted user input reaches this assignment, malicious scripts can execute in the browser (XSS).',
            suggestedFix: "Use '.textContent' for plain text, or sanitize HTML with a trusted sanitizer before rendering.",
            confidence: 'high',
            isPotentialRisk: true,
          });
        }
      } else if (chain === 'window.location' || chain === 'location.href' || chain === 'window.location.href') {
        const right = n.right as AstNode | undefined;
        if (right && right.type !== 'StringLiteral') {
          findings.push({
            id: nextId('redirect'),
            source: 'local-static',
            title: 'Dynamic navigation assignment may enable open redirects',
            category: 'security',
            severity: 'medium',
            lineStart,
            lineEnd,
            column,
            explanation: `Assigning a dynamic expression to '${chain}' can redirect users or execute javascript: URLs if unvalidated.`,
            whyItMatters: 'Unvalidated redirect targets can be abused in phishing flows or script execution.',
            suggestedFix: 'Validate the URL scheme (allow only https:/http: or safe relative paths) and verify expected hosts.',
            confidence: 'medium',
            isPotentialRisk: true,
          });
        }
      }
    }

    if (n.type === 'JSXAttribute') {
      const attrName = (n.name as AstNode | undefined)?.name;
      if (attrName === 'dangerouslySetInnerHTML') {
        findings.push({
          id: nextId('jsx-xss'),
          source: 'local-static',
          title: "Use of React 'dangerouslySetInnerHTML'",
          category: 'security',
          severity: 'high',
          lineStart,
          lineEnd,
          column,
          explanation: 'dangerouslySetInnerHTML injects raw HTML directly into the DOM, bypassing React text escaping.',
          whyItMatters: 'Any unsanitized input passed here can trigger cross-site scripting (XSS).',
          suggestedFix: 'Render structured JSX elements or plain text children instead, or sanitize HTML strictly before passing it.',
          confidence: 'high',
          isPotentialRisk: true,
        });
      }
    }

    // 3. Call expressions: eval, new Function, setTimeout string, SQLi, document.write, JSON.parse
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const calleeChain = getMemberChain(n.callee as AstNode);
      const args = (n.arguments as AstNode[] | undefined) ?? [];

      if (calleeChain === 'eval' || (n.type === 'NewExpression' && calleeChain === 'Function')) {
        findings.push({
          id: nextId('eval'),
          source: 'local-ast',
          title: `Dynamic code execution via '${n.type === 'NewExpression' ? 'new Function()' : 'eval()'}'`,
          category: 'security',
          severity: 'high',
          lineStart,
          lineEnd,
          column,
          explanation: 'Executing dynamically constructed strings as JavaScript prevents static analysis and can run untrusted code.',
          whyItMatters: 'Attackers who influence any part of the string gain full script execution privileges.',
          suggestedFix: 'Replace dynamic evaluation with explicit functions, switch statements, or JSON.parse() for data.',
          confidence: 'high',
          isPotentialRisk: true,
        });
      } else if (
        (calleeChain === 'setTimeout' || calleeChain === 'setInterval') &&
        args[0] &&
        (args[0].type === 'StringLiteral' || args[0].type === 'TemplateLiteral')
      ) {
        findings.push({
          id: nextId('timer-eval'),
          source: 'local-ast',
          title: `String argument passed to '${calleeChain}()'`,
          category: 'security',
          severity: 'medium',
          lineStart,
          lineEnd,
          column,
          explanation: `Passing a string to ${calleeChain}() causes the runtime to evaluate it like eval().`,
          whyItMatters: 'It introduces dynamic code execution risks and hurts readability and optimization.',
          suggestedFix: `Pass a function callback to ${calleeChain}(() => { ... }, delay) instead of a string.`,
          confidence: 'high',
          isPotentialRisk: false,
        });
      } else if (calleeChain === 'document.write' || calleeChain === 'document.writeln') {
        findings.push({
          id: nextId('doc-write'),
          source: 'local-static',
          title: `Legacy DOM injection via '${calleeChain}()'`,
          category: 'security',
          severity: 'high',
          lineStart,
          lineEnd,
          column,
          explanation: `${calleeChain}() writes raw HTML directly into the document stream.`,
          whyItMatters: 'It can overwrite the entire page if called after load and creates XSS risk with dynamic data.',
          suggestedFix: 'Use document.createElement() with textContent or modern framework rendering instead.',
          confidence: 'high',
          isPotentialRisk: true,
        });
      } else if (
        /\.(query|execute|raw)$/.test(calleeChain) &&
        args[0] &&
        (isDynamicSqlExpr(args[0]) ||
          (args[0].type === 'Identifier' && dynamicSqlVars.has(String(args[0].name ?? ''))))
      ) {
        findings.push({
          id: nextId('sqli'),
          source: 'local-static',
          title: 'Potential SQL injection in database query call',
          category: 'security',
          severity: 'critical',
          lineStart,
          lineEnd,
          column,
          explanation: `The call to '${calleeChain}()' interpolates or concatenates values directly into the query string.`,
          whyItMatters: 'Attackers can manipulate unparameterized parameters to read, modify, or delete database records.',
          suggestedFix: 'Use parameterized placeholders ($1, ?, or ORM bindings) and pass user values as separate parameter arguments.',
          confidence: 'high',
          isPotentialRisk: true,
        });
      } else if (calleeChain === 'JSON.parse' && tryDepth === 0) {
        findings.push({
          id: nextId('json-parse'),
          source: 'local-ast',
          title: 'JSON.parse() called without a surrounding try/catch',
          category: 'reliability',
          severity: 'medium',
          lineStart,
          lineEnd,
          column,
          explanation: 'JSON.parse() throws a SyntaxError immediately if the input string is malformed or empty.',
          whyItMatters: 'An uncaught SyntaxError will crash the current request handler or UI render.',
          suggestedFix: 'Wrap JSON.parse() in a try/catch block and handle invalid payloads gracefully.',
          confidence: 'high',
          isPotentialRisk: false,
        });
      } else if (calleeChain === 'console.log') {
        const sensitiveArg = args.find(
          (arg) =>
            arg.type === 'Identifier' &&
            SECRET_NAME_RE.test(String(arg.name ?? '')) &&
            !SAFE_NAME_SUFFIX_RE.test(String(arg.name ?? '')),
        );
        if (sensitiveArg) {
          findings.push({
            id: nextId('log-secret'),
            source: 'local-static',
            title: `Potential sensitive variable logged via console.log('${String(sensitiveArg.name)}')`,
            category: 'security',
            severity: 'medium',
            lineStart,
            lineEnd,
            column,
            explanation: 'Logging variables that may hold passwords, tokens, or keys exposes them in terminal or browser logs.',
            whyItMatters: 'Log aggregators and browser consoles are often accessible to broader teams or attackers.',
            suggestedFix: 'Remove sensitive fields from log statements or mask them before logging.',
            confidence: 'medium',
            isPotentialRisk: true,
          });
        }
      }
    }

    // 4. Empty or overly silent catch block
    if (n.type === 'CatchClause') {
      const body = n.body as AstNode | undefined;
      const stmts = (body?.body as unknown[] | undefined) ?? [];
      if (stmts.length === 0) {
        findings.push({
          id: nextId('empty-catch'),
          source: 'local-ast',
          title: 'Empty catch block silently swallows errors',
          category: 'reliability',
          severity: 'medium',
          lineStart,
          lineEnd,
          column,
          explanation: 'Errors caught by this try/catch are completely ignored with no logging, fallback, or rethrow.',
          whyItMatters: 'Silent failures hide bugs and make production issues very hard to diagnose.',
          suggestedFix: 'Log the error safely, surface a clear failure state, or rethrow if the caller needs to handle it.',
          confidence: 'high',
          isPotentialRisk: false,
        });
      }
    }

    // 5. Loose equality == / != (ignore == null / != null)
    if (n.type === 'BinaryExpression' && (n.operator === '==' || n.operator === '!=')) {
      const left = n.left as AstNode | undefined;
      const right = n.right as AstNode | undefined;
      const comparesNull = left?.type === 'NullLiteral' || right?.type === 'NullLiteral';
      if (!comparesNull) {
        const strictOp = n.operator === '==' ? '===' : '!==';
        findings.push({
          id: nextId('loose-eq'),
          source: 'local-ast',
          title: `Loose equality '${String(n.operator)}' triggers implicit type coercion`,
          category: 'bug',
          severity: 'low',
          lineStart,
          lineEnd,
          column,
          explanation: `Using '${String(n.operator)}' converts values between strings, numbers, and booleans before comparing (e.g. "0" == false is true).`,
          whyItMatters: 'Unexpected type coercion often creates subtle logic or authorization bypass bugs.',
          suggestedFix: `Use strict equality '${strictOp}' instead.`,
          confidence: 'high',
          isPotentialRisk: false,
        });
      }
    }

    // Traverse child properties cleanly
    for (const key of Object.keys(n)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key === 'comments' || key === 'tokens') {
        continue;
      }
      const child = n[key];
      if (!child || typeof child !== 'object') continue;
      if (key === 'block' && n.type === 'TryStatement') {
        visit(child, nextTryDepth);
      } else {
        visit(child, tryDepth);
      }
    }
  };

  visit(ast.program, 0);

  return { findings, syntaxErrorCount };
}
