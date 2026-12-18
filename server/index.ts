import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { z } from "zod";
import {
  DETAIL_LEVELS,
  PROMPT_STYLES,
  type HealthResponse,
} from "../shared/types.js";
import {
  AppError,
  DEFAULT_GEMINI_MODEL,
  SUPPORTED_GEMINI_MODELS,
  analyzeImageToPrompt,
  refineBilingualPrompts,
} from "./ai-service.js";
import { getLocalModelState } from "./local-vision.js";
import { ensureProxyDispatcher } from "./proxy.js";
import { fetchPublicImageAsBase64 } from "./url-fetcher.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Initialize outbound proxy dispatcher at startup (supports env vars & Windows system proxy)
ensureProxyDispatcher();

const ProviderConfigSchema = z
  .object({
    provider: z.enum(["local", "gemini", "openai-compatible"]),
    apiKey: z.string().max(400).optional(),
    model: z.string().max(120).optional(),
    baseUrl: z.string().max(400).optional(),
    proxyUrl: z.string().max(250).optional(),
  })
  .optional();

const AnalyzeRequestSchema = z.object({
  imageBase64: z.string().optional(),
  mimeType: z.string().max(80).optional(),
  imageUrl: z.string().url().max(2000).optional(),
  style: z.enum(PROMPT_STYLES).default("universal"),
  detailLevel: z.enum(DETAIL_LEVELS).default("standard"),
  aspectRatioHint: z.string().max(20).optional(),
  customFocus: z.string().max(300).optional(),
  providerConfig: ProviderConfigSchema,
});

const RefineRequestSchema = z.object({
  promptZh: z.string().max(5000),
  promptEn: z.string().max(5000),
  instruction: z.string().max(600).default(""),
  direction: z.enum(["enhance", "sync_zh_to_en", "sync_en_to_zh"]),
  style: z.enum(PROMPT_STYLES).default("universal"),
  providerConfig: ProviderConfigSchema,
});

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    const detectedProxy = ensureProxyDispatcher();
    const localState = getLocalModelState();
    const payload: HealthResponse = {
      ok: true,
      hasServerGeminiKey: Boolean(
        process.env.GEMINI_API_KEY?.trim() ||
          process.env.GOOGLE_API_KEY?.trim()
      ),
      defaultGeminiModel: DEFAULT_GEMINI_MODEL,
      supportedGeminiModels: [...SUPPORTED_GEMINI_MODELS],
      detectedProxy,
      supportsServerLocalAI: true,
      localModelStatus: localState.status,
      localModelCached: localState.cached,
    };
    res.json(payload);
  });

  app.post("/api/fetch-image", async (req, res, next) => {
    try {
      ensureProxyDispatcher();
      const urlSchema = z.object({ imageUrl: z.string().url().max(2000) });
      const { imageUrl } = urlSchema.parse(req.body);
      const fetched = await fetchPublicImageAsBase64(imageUrl);
      res.json({
        dataUrl: `data:${fetched.mimeType};base64,${fetched.base64}`,
        mimeType: fetched.mimeType,
        byteLength: fetched.byteLength,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/analyze", async (req, res, next) => {
    try {
      const parsed = AnalyzeRequestSchema.parse(req.body);
      const result = await analyzeImageToPrompt(parsed);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/refine", async (req, res, next) => {
    try {
      const parsed = RefineRequestSchema.parse(req.body);
      const result = await refineBilingualPrompts(parsed);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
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
      console.error("[PromptLens API Error]", message);
      res.status(500).json({ error: message, code: "INTERNAL_ERROR" });
    }
  );

  const isProd =
    process.env.NODE_ENV === "production" || process.argv.includes("--prod");
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      root: rootDir,
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(rootDir, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  return app;
}

const port = Number.parseInt(process.env.PORT || "3000", 10);

createApp()
  .then((app) => {
    app.listen(port, "0.0.0.0", () => {
      console.log(`PromptLens server listening on http://0.0.0.0:${port}`);
    });
  })
  .catch((err) => {
    console.error("Failed to start PromptLens server:", err);
    process.exit(1);
  });
