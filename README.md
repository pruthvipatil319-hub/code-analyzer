# CodeLens

CodeLens is an AI-assisted code review workbench that helps developers inspect source code for syntax errors, common bugs, and potential security risks, with line-linked explanations and concrete fix suggestions.

## Features

- **Language-aware syntax parsing**:
  - **Python** via Python's built-in `ast` parser (`python3`).
  - **JavaScript & TypeScript** (including JSX/TSX) via `@babel/parser`.
- **Conservative static checks**:
  - Hard-coded credentials and token literals
  - Potential SQL injection via string concatenation, f-strings, or template literals in query calls
  - Unsafe HTML injection (`innerHTML`, `outerHTML`, `document.write`, `dangerouslySetInnerHTML`)
  - Dynamic code execution (`eval`, `exec`, `new Function`, string-based `setTimeout`/`setInterval`)
  - Overly broad or silent exception handling (`except:`, empty `catch`)
  - Risky deserialization/commands (`pickle.loads`, `yaml.load` without `SafeLoader`, `shell=True`)
  - Common correctness pitfalls (mutable default arguments in Python, `== None`, loose `==`, `JSON.parse` without `try/catch`)
- **Optional server-side Gemini review**:
  - When `GEMINI_API_KEY` is configured on the server, CodeLens requests structured JSON findings and suggested improved code from Gemini while validating all outputs before display.
  - When no key is configured—or if the AI service fails—CodeLens operates cleanly in **Local analysis** mode using AST and static checks only.
- **Deterministic quality score (0–100)**:
  - Computed deterministically from reported findings by severity, independent of AI text.
- **Interactive workbench**:
  - Line-numbered editor with syntax highlighting, file upload, sample snippets, severity/category filters, click-to-jump line highlighting, before/after diff view, and Copy / Apply to editor actions.

## Prerequisites

- **Node.js** 22+
- **Python 3** (`python3` available on `PATH` for Python AST syntax and static analysis)

## Setup & Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```

2. (Optional) Configure AI-assisted review by setting `GEMINI_API_KEY` in your environment or `.env` file (see `.env.example`). Never commit real keys or expose them in browser variables (`VITE_*`).

3. Start the development server (runs Express API + Vite frontend on port 3000):
   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000` in your browser.

### Production Build, Tests & Type Check

- Run automated test suite (Node built-in test runner):
  ```bash
  npm test
  ```
- Type-check:
  ```bash
  npm run lint
  ```
- Build frontend bundle:
  ```bash
  npm run build
  ```
- Run production server:
  ```bash
  npm start
  ```

## Supported Languages

- **Python** (`.py`)
- **JavaScript** (`.js`, `.jsx`, `.mjs`, `.cjs`)
- **TypeScript** (`.ts`, `.tsx`, `.mts`, `.cts`)

Unsupported languages (such as Go, Rust, Java, C/C++, Ruby, HTML, CSS, or SQL) are detected and reported clearly without running misleading checks.

## Security & Privacy Notes

- Submitted code is **never executed**. Both Python `ast.parse` and JS/TS parsing inspect source text statically.
- Submitted source code is **not logged** by the server.
- Request and file uploads are bounded to **80 KB** (`80,000` characters).
- The Gemini API key is read strictly on the server via `process.env.GEMINI_API_KEY`.

## Known Analysis Limitations

- Static checks use single-file AST inspection and cannot trace data flow across multiple files, external modules, or runtime frameworks.
- Pattern-based security checks (such as potential SQL injection or hard-coded secret detection) identify **potential risks** that require developer verification and may produce false positives or miss complex indirect flows.
- A high quality score indicates fewer detected issues in static checks; it does **not** guarantee that code is free of bugs, logic errors, or security vulnerabilities.
