export type SupportedLanguage = 'python' | 'javascript' | 'typescript';
export type LanguageOption = 'auto' | SupportedLanguage;

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Category = 'syntax' | 'security' | 'bug' | 'reliability' | 'maintainability';
export type Confidence = 'high' | 'medium' | 'low';
export type FindingSource = 'local-ast' | 'local-static' | 'ai-review';

export type EvaluationCategoryKey =
  | 'codeQuality'
  | 'security'
  | 'efficiency'
  | 'testing'
  | 'accessibility'
  | 'alignment';

export type EvaluationCategoryStatus = 'strong' | 'moderate' | 'low' | 'not-assessed';

export interface EvaluationCategoryScore {
  key: EvaluationCategoryKey;
  label: string;
  score: number | null;
  status: EvaluationCategoryStatus;
  description: string;
  reason: string;
  linkedCategories: Category[];
  findingCount: number;
}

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
  score: number | null;
  band: string;
  explanation: string;
  formulaSummary: string;
  disclaimer: string;
  assessedCount: number;
  totalCategories: number;
  severityCounts: Record<Severity, number>;
  categories: EvaluationCategoryScore[];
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
