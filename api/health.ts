import {
  DEFAULT_GEMINI_MODEL,
  SUPPORTED_GEMINI_MODELS,
} from "../server/cloud-ai.js";
import type { HealthResponse } from "../shared/types.js";
import type { VercelReq, VercelRes } from "./_utils.js";

export default function handler(_req: VercelReq, res: VercelRes): void {
  const payload: HealthResponse = {
    ok: true,
    hasServerGeminiKey: Boolean(
      process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_API_KEY?.trim()
    ),
    defaultGeminiModel: DEFAULT_GEMINI_MODEL,
    supportedGeminiModels: [...SUPPORTED_GEMINI_MODELS],
    detectedProxy: null,
    supportsServerLocalAI: false,
    localModelStatus: "idle",
    localModelCached: false,
  };
  res.status(200).json(payload);
}
