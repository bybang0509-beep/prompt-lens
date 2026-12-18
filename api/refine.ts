import { z } from "zod";
import { refineWithCloudAI } from "../server/cloud-ai.js";
import { PROMPT_STYLES } from "../shared/types.js";
import {
  handleApiError,
  parseJsonBody,
  type VercelReq,
  type VercelRes,
} from "./_utils.js";

const RefineRequestSchema = z.object({
  promptZh: z.string().max(5000),
  promptEn: z.string().max(5000),
  instruction: z.string().max(600).default(""),
  direction: z.enum(["enhance", "sync_zh_to_en", "sync_en_to_zh"]),
  style: z.enum(PROMPT_STYLES).default("universal"),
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
    const parsed = parseJsonBody(req, RefineRequestSchema);
    const result = await refineWithCloudAI(parsed, null);
    res.status(200).json(result);
  } catch (err) {
    handleApiError(res, err);
  }
}
