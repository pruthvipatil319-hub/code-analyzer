import { spawn } from 'node:child_process';
import path from 'node:path';
import type { Finding } from '../src/types/codelens.ts';

const PYTHON_ANALYZER_SCRIPT = path.resolve(process.cwd(), 'server', 'analyze_python.py');

export interface PythonAnalysisResult {
  findings: Finding[];
  syntaxError: boolean;
  pythonAvailable: boolean;
  errorMessage?: string;
}

export async function analyzePythonCode(code: string): Promise<PythonAnalysisResult> {
  return new Promise((resolve) => {
    const child = spawn('python3', ['-I', PYTHON_ANALYZER_SCRIPT], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH ?? '',
        PYTHONDONTWRITEBYTECODE: '1',
        PYTHONIOENCODING: 'utf-8',
      },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({
          findings: [],
          syntaxError: false,
          pythonAvailable: true,
          errorMessage: 'Python AST analysis timed out after 5 seconds.',
        });
      }
    }, 5000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (err.code === 'ENOENT') {
        resolve({
          findings: [],
          syntaxError: false,
          pythonAvailable: false,
          errorMessage: 'Python 3 runtime (python3) is not installed on this server.',
        });
      } else {
        resolve({
          findings: [],
          syntaxError: false,
          pythonAvailable: false,
          errorMessage: 'Unable to launch Python AST parser.',
        });
      }
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      if (exitCode !== 0 || !stdout.trim()) {
        resolve({
          findings: [],
          syntaxError: false,
          pythonAvailable: true,
          errorMessage: stderr ? 'Python AST parser returned an unexpected error.' : 'Python AST parser returned no output.',
        });
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as { syntaxError?: boolean; findings?: Finding[] };
        resolve({
          findings: Array.isArray(parsed.findings) ? parsed.findings : [],
          syntaxError: Boolean(parsed.syntaxError),
          pythonAvailable: true,
        });
      } catch {
        resolve({
          findings: [],
          syntaxError: false,
          pythonAvailable: true,
          errorMessage: 'Failed to parse output from Python AST analyzer.',
        });
      }
    });

    child.stdin.write(JSON.stringify({ code }));
    child.stdin.end();
  });
}
