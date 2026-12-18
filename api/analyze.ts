import { z } from "zod";
import { analyzeWithCloudAI } from "../server/cloud-ai.js";
import { DETAIL_LEVELS, PROMPT_STYLES } from "../shared/types.js";
import {
  handleApiError,
  parseJsonBody,
  type VercelReq,
  type VercelRes,
} from "./_utils.js";

const AnalyzeRequestSchema = z.object({
  imageBase64: z.string().optional(),
  mimeType: z.string().max(80).optional(),
  imageUrl: z.string().url().max(2000).optional(),
  style: z.enum(PROMPT_STYLES).default("universal"),
  detailLevel: z.enum(DETAIL_LEVELS).default("standard"),
  aspectRatioHint: z.string().max(20).optional(),
  customFocus: z.string().max(300).optional(),
  providerConfig: z
    .object({
      provider: z.enum(["local", "gemini", "openai-compatible"]),
      apiKey: z.string().max(400).optional(),
      model: z.string().max(120).optional(),
      baseUrl: z.string().max(400).optional(),
      proxyUrl: z.string().max(250).optional(),
    })
    .optional(),
});

export default async function handler(
  req: VercelReq,
  res: VercelRes
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const parsed = parseJsonBody(req, AnalyzeRequestSchema);
    const result = await analyzeWithCloudAI(parsed, null);
    res.status(200).json(result);
  } catch (err) {
    handleApiError(res, err);
  }
}
