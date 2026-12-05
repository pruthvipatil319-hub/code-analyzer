import 'dotenv/config';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { analyzeJsTsCode } from './server/analyzeJsTs';
import { analyzePythonCode } from './server/analyzePython';
import { runGeminiReview } from './server/geminiReview';
import { detectLanguage } from './server/languageDetect';
import { generateLocalRefactor } from './server/localRefactor';
import { calculateQualityScore } from './server/scoring';
import {
  AnalysisResponse,
  Finding,
  LanguageOption,
  ServerStatusResponse,
  SupportedLanguage,
} from './src/types/codelens';

const execFileAsync = promisify(execFile);

const MAX_CODE_CHARS = 80_000;
const PORT = Number(process.env.PORT) || 3000;

let pythonAvailableCache: boolean | null = null;

async function checkPythonAvailable(): Promise<boolean> {
  if (pythonAvailableCache !== null) return pythonAvailableCache;
  try {
    await execFileAsync('python3', ['--version'], { timeout: 2000 });
    pythonAvailableCache = true;
  } catch {
    pythonAvailableCache = false;
  }
  return pythonAvailableCache;
}

function mergeFindings(localFindings: Finding[], aiFindings: Finding[]): Finding[] {
  const merged = [...localFindings];
  for (const aiItem of aiFindings) {
    const overlaps = localFindings.some(
      (localItem) =>
        Math.abs(localItem.lineStart - aiItem.lineStart) <= 1 &&
        (localItem.category === aiItem.category ||
          (localItem.category === 'syntax' && aiItem.category === 'syntax')),
    );
    if (!overlaps) {
      merged.push(aiItem);
    }
  }

  const severityRank: Record<Finding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };

  return merged.sort((a, b) => {
    const sevDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.lineStart - b.lineStart;
  });
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '160kb' }));

  // Do not log submitted source code; return clear JSON for oversized payloads
  app.use(
    (
      err: { type?: string; status?: number },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error: `Submission exceeds the ${Math.round(MAX_CODE_CHARS / 1000)} KB size limit.`,
        });
        return;
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      next(err);
    },
  );

  app.get('/api/status', async (_req, res) => {
    const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const pythonAvailable = await checkPythonAvailable();
    const payload: ServerStatusResponse = {
      aiConfigured,
      mode: aiConfigured ? 'ai-assisted' : 'local-only',
      supportedLanguages: ['python', 'javascript', 'typescript'],
      maxCodeChars: MAX_CODE_CHARS,
      pythonAvailable,
    };
    res.json(payload);
  });

  app.post('/api/analyze', async (req, res) => {
    const body = req.body as {
      code?: unknown;
      language?: unknown;
      filename?: unknown;
    } | null;

    if (!body || typeof body.code !== 'string') {
      res.status(400).json({ error: 'Please provide source code as a text string.' });
      return;
    }

    const code = body.code;
    if (!code.trim()) {
      res.status(400).json({ error: 'Source code is empty. Paste code or load a sample first.' });
      return;
    }

    if (code.length > MAX_CODE_CHARS) {
      res.status(413).json({
        error: `Source file is too large (${code.length.toLocaleString()} characters). Maximum allowed is ${MAX_CODE_CHARS.toLocaleString()} characters.`,
      });
      return;
    }

    const requestedLang = (
      typeof body.language === 'string' ? body.language : 'auto'
    ) as LanguageOption;
    const allowedLangs = new Set<LanguageOption>(['auto', 'python', 'javascript', 'typescript']);
    if (!allowedLangs.has(requestedLang)) {
      res.status(400).json({ error: 'Unsupported language parameter.' });
      return;
    }

    const filename =
      typeof body.filename === 'string' && body.filename.length <= 200
        ? path.basename(body.filename)
        : undefined;

    const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const lineCount = code.split(/\r?\n/).length;

    let resolvedLang: SupportedLanguage | 'unsupported';
    let detectedLanguageLabel = '';
    let unsupportedReason: string | undefined;

    if (requestedLang === 'auto') {
      const detection = detectLanguage(code, filename);
      resolvedLang = detection.detected;
      detectedLanguageLabel = detection.label;
      if (resolvedLang === 'unsupported') {
        unsupportedReason = detection.reason;
      }
    } else {
      // Even if user left a file upload extension that is unsupported while on a specific tab, honor explicit choice
      resolvedLang = requestedLang;
      detectedLanguageLabel =
        requestedLang === 'python'
          ? 'Python'
          : requestedLang === 'typescript'
            ? 'TypeScript'
            : 'JavaScript';
    }

    if (resolvedLang === 'unsupported') {
      const unsupportedPayload: AnalysisResponse = {
        supported: false,
        language: 'unsupported',
        detectedLanguageLabel,
        unsupportedReason:
          unsupportedReason ??
          `${detectedLanguageLabel} is not currently supported. CodeLens analyzes Python, JavaScript, and TypeScript.`,
        analysisMode: aiConfigured ? 'ai-assisted' : 'local-only',
        aiStatus: {
          configured: aiConfigured,
          used: false,
        },
        summary: `${detectedLanguageLabel} was detected, which is outside the supported languages (Python, JavaScript, TypeScript).`,
        qualityScore: null,
        findings: [],
        improvedCode: null,
        improvedCodeSource: null,
        lineCount,
      };
      res.json(unsupportedPayload);
      return;
    }

    let localFindings: Finding[] = [];
    let localRuntimeWarning: string | undefined;

    if (resolvedLang === 'python') {
      const pyResult = await analyzePythonCode(code);
      localFindings = pyResult.findings;
      if (pyResult.errorMessage) {
        localRuntimeWarning = pyResult.errorMessage;
      }
    } else {
      const jsResult = analyzeJsTsCode(code, resolvedLang, filename);
      localFindings = jsResult.findings;
    }

    // Optional server-side Gemini enhancement
    let aiFindings: Finding[] = [];
    let aiUsed = false;
    let aiFallbackReason: string | undefined;
    let aiImprovedCode: string | null = null;
    let aiSummary: string | undefined;

    if (aiConfigured) {
      const aiResult = await runGeminiReview(code, resolvedLang, localFindings);
      aiUsed = aiResult.used;
      aiFindings = aiResult.findings;
      aiImprovedCode = aiResult.improvedCode;
      aiSummary = aiResult.summary;
      aiFallbackReason = aiResult.fallbackReason;
    }

    const combinedFindings = mergeFindings(localFindings, aiFindings);
    const qualityScore = calculateQualityScore(combinedFindings);

    let improvedCode: string | null = aiImprovedCode;
    let improvedCodeSource: AnalysisResponse['improvedCodeSource'] = aiImprovedCode
      ? 'ai-review'
      : null;
    let improvedCodeNote: string | undefined;

    if (!improvedCode) {
      const localRefactor = generateLocalRefactor(code, resolvedLang, combinedFindings);
      improvedCode = localRefactor.improvedCode;
      improvedCodeSource = localRefactor.improvedCode ? 'local-refactor' : null;
      improvedCodeNote = localRefactor.note;
    } else {
      improvedCodeNote =
        'Suggested revision generated by AI review. Verify behavior before applying to production.';
    }

    if (localRuntimeWarning) {
      aiFallbackReason = aiFallbackReason
        ? `${localRuntimeWarning} ${aiFallbackReason}`
        : localRuntimeWarning;
    }

    const mode: AnalysisResponse['analysisMode'] = aiUsed ? 'ai-assisted' : 'local-only';

    const defaultSummary =
      combinedFindings.length === 0
        ? `Analyzed ${lineCount} line${lineCount === 1 ? '' : 's'} of ${detectedLanguageLabel} with no issues flagged.`
        : `Found ${combinedFindings.length} item${combinedFindings.length === 1 ? '' : 's'} across ${lineCount} lines of ${detectedLanguageLabel}.`;

    const responsePayload: AnalysisResponse = {
      supported: true,
      language: resolvedLang,
      detectedLanguageLabel,
      analysisMode: mode,
      aiStatus: {
        configured: aiConfigured,
        used: aiUsed,
        fallbackReason: aiFallbackReason,
      },
      summary: aiSummary || defaultSummary,
      qualityScore,
      findings: combinedFindings,
      improvedCode,
      improvedCodeSource,
      improvedCodeNote,
      lineCount,
    };

    res.json(responsePayload);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CodeLens server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CodeLens server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
