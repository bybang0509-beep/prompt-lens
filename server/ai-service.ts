import type {
  AnalyzeRequestBody,
  PromptAnalysisResult,
  RefineRequestBody,
} from "../shared/types.js";
import {
  AppError,
  DEFAULT_GEMINI_MODEL,
  SUPPORTED_GEMINI_MODELS,
  analyzeWithCloudAI,
  normalizeAndValidateAnalysis,
  prepareAnalyzeImageInput,
  refineWithCloudAI,
} from "./cloud-ai.js";
import { analyzeImageLocally, refinePromptsLocally } from "./local-vision.js";
import { ensureProxyDispatcher } from "./proxy.js";

export {
  AppError,
  DEFAULT_GEMINI_MODEL,
  SUPPORTED_GEMINI_MODELS,
  normalizeAndValidateAnalysis,
};

function shouldUseLocalProvider(
  requestedProvider: string | undefined,
  apiKey: string | undefined
): boolean {
  const hasAnyGeminiKey = Boolean(
    apiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim()
  );
  return (
    requestedProvider === "local" || (!requestedProvider && !hasAnyGeminiKey)
  );
}

export async function analyzeImageToPrompt(
  body: AnalyzeRequestBody
): Promise<PromptAnalysisResult> {
  const activeProxy = ensureProxyDispatcher(body.providerConfig?.proxyUrl);

  if (
    shouldUseLocalProvider(
      body.providerConfig?.provider,
      body.providerConfig?.apiKey
    )
  ) {
    const imageData = await prepareAnalyzeImageInput(body);
    return analyzeImageLocally({
      base64: imageData.base64,
      mimeType: imageData.mimeType,
      style: body.style,
      detailLevel: body.detailLevel,
      aspectRatio: imageData.aspectRatio,
      customFocus: body.customFocus,
    });
  }

  return analyzeWithCloudAI(body, activeProxy);
}

export async function refineBilingualPrompts(
  body: RefineRequestBody
): Promise<{ promptZh: string; promptEn: string }> {
  const activeProxy = ensureProxyDispatcher(body.providerConfig?.proxyUrl);

  if (
    shouldUseLocalProvider(
      body.providerConfig?.provider,
      body.providerConfig?.apiKey
    )
  ) {
    return refinePromptsLocally(body);
  }

  return refineWithCloudAI(body, activeProxy);
}
