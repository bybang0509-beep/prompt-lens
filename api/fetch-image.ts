import { z } from "zod";
import { fetchPublicImageAsBase64 } from "../server/url-fetcher.js";
import {
  handleApiError,
  parseJsonBody,
  type VercelReq,
  type VercelRes,
} from "./_utils.js";

const UrlSchema = z.object({ imageUrl: z.string().url().max(2000) });

export default async function handler(
  req: VercelReq,
  res: VercelRes
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const { imageUrl } = parseJsonBody(req, UrlSchema);
    const fetched = await fetchPublicImageAsBase64(imageUrl);
    res.status(200).json({
      dataUrl: `data:${fetched.mimeType};base64,${fetched.base64}`,
      mimeType: fetched.mimeType,
      byteLength: fetched.byteLength,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
