import { z } from "zod";

export const PROMPT_STYLES = [
  "universal",
  "midjourney",
  "stable_diffusion",
  "concise",
] as const;

export type PromptStyle = (typeof PROMPT_STYLES)[number];

export const DETAIL_LEVELS = ["concise", "standard", "master"] as const;

export type DetailLevel = (typeof DETAIL_LEVELS)[number];

export const TAG_CATEGORIES = [
  "subject",
  "style",
  "composition",
  "lighting",
  "color",
  "detail",
  "mood",
] as const;

export type TagCategory = (typeof TAG_CATEGORIES)[number];

export const PromptTagSchema = z.object({
  category: z.enum(TAG_CATEGORIES),
  zh: z.string(),
  en: z.string(),
});

export type PromptTag = z.infer<typeof PromptTagSchema>;

export const ColorSwatchSchema = z.object({
  hex: z.string(),
  nameZh: z.string(),
  nameEn: z.string(),
});

export type ColorSwatch = z.infer<typeof ColorSwatchSchema>;

export const PromptBreakdownSchema = z.object({
  subjectZh: z.string(),
  subjectEn: z.string(),
  styleZh: z.string(),
  styleEn: z.string(),
  compositionZh: z.string(),
  compositionEn: z.string(),
  lightingZh: z.string(),
  lightingEn: z.string(),
  colorMoodZh: z.string(),
  colorMoodEn: z.string(),
});

export type PromptBreakdown = z.infer<typeof PromptBreakdownSchema>;

export const AIAnalysisPayloadSchema = z.object({
  titleZh: z.string(),
  titleEn: z.string(),
  promptZh: z.string(),
  promptEn: z.string(),
  shortPromptZh: z.string(),
  shortPromptEn: z.string(),
  negativePromptZh: z.string(),
  negativePromptEn: z.string(),
  midjourneyParams: z.string(),
  breakdown: PromptBreakdownSchema,
  tags: z.array(PromptTagSchema).min(3).max(18),
  palette: z.array(ColorSwatchSchema).min(3).max(6),
});

export type AIAnalysisPayload = z.infer<typeof AIAnalysisPayloadSchema>;

export interface PromptAnalysisResult extends AIAnalysisPayload {
  aspectRatio: string;
  providerUsed: string;
  modelUsed: string;
  isDemo?: boolean;
  analyzedAt: string;
}

export type AIProvider = "local" | "gemini" | "openai-compatible";

export interface ProviderConfig {
  provider: AIProvider;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  proxyUrl?: string;
}

export interface AnalyzeRequestBody {
  imageBase64?: string;
  mimeType?: string;
  imageUrl?: string;
  style: PromptStyle;
  detailLevel: DetailLevel;
  aspectRatioHint?: string;
  customFocus?: string;
  providerConfig?: ProviderConfig;
}

export interface RefineRequestBody {
  promptZh: string;
  promptEn: string;
  instruction: string;
  direction: "enhance" | "sync_zh_to_en" | "sync_en_to_zh";
  style: PromptStyle;
  providerConfig?: ProviderConfig;
}

export interface HealthResponse {
  ok: boolean;
  hasServerGeminiKey: boolean;
  defaultGeminiModel: string;
  supportedGeminiModels: string[];
  detectedProxy: string | null;
  supportsServerLocalAI: boolean;
  localModelStatus: "idle" | "loading" | "ready";
  localModelCached: boolean;
}
