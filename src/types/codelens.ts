export type SupportedLanguage = 'python' | 'javascript' | 'typescript';
export type LanguageOption = 'auto' | SupportedLanguage;

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Category = 'syntax' | 'security' | 'bug' | 'reliability' | 'maintainability';
export type Confidence = 'high' | 'medium' | 'low';
export type FindingSource = 'local-ast' | 'local-static' | 'ai-review';

export interface Finding {
  id: string;
  source: FindingSource;
  title: string;
  category: Category;
  severity: Severity;
  lineStart: number;
  lineEnd: number;
  column?: number;
  explanation: string;
  whyItMatters: string;
  suggestedFix: string;
  confidence: Confidence;
  isPotentialRisk: boolean;
}

export interface QualityScore {
  score: number;
  band: string;
  explanation: string;
  disclaimer: string;
  severityCounts: Record<Severity, number>;
}

export interface AiReviewStatus {
  configured: boolean;
  used: boolean;
  fallbackReason?: string;
}

export interface AnalysisResponse {
  supported: boolean;
  language: SupportedLanguage | 'unsupported';
  detectedLanguageLabel: string;
  unsupportedReason?: string;
  analysisMode: 'local-only' | 'ai-assisted';
  aiStatus: AiReviewStatus;
  summary: string;
  qualityScore: QualityScore | null;
  findings: Finding[];
  improvedCode: string | null;
  improvedCodeSource: 'ai-review' | 'local-refactor' | null;
  improvedCodeNote?: string;
  lineCount: number;
}

export interface ServerStatusResponse {
  aiConfigured: boolean;
  mode: 'local-only' | 'ai-assisted';
  supportedLanguages: SupportedLanguage[];
  maxCodeChars: number;
  pythonAvailable: boolean;
}
