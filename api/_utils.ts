import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { AppError } from "../server/cloud-ai.js";

export type VercelReq = IncomingMessage & {
  method?: string;
  body?: unknown;
};

export type VercelRes = ServerResponse & {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
};

export function parseJsonBody<Output, Input = Output>(
  req: VercelReq,
  schema: z.ZodType<Output, z.ZodTypeDef, Input>
): Output {
  const raw =
    typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
  return schema.parse(raw);
}

export function handleApiError(res: VercelRes, err: unknown): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => i.message).join("; "),
      code: "VALIDATION_ERROR",
    });
    return;
  }
  const message =
    err instanceof Error ? err.message : "Unexpected server error.";
  res.status(500).json({ error: message, code: "INTERNAL_ERROR" });
}
