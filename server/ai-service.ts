import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  AIAnalysisPayloadSchema,
  TAG_CATEGORIES,
  type AIAnalysisPayload,
  type AnalyzeRequestBody,
  type PromptAnalysisResult,
  type ProviderConfig,
  type RefineRequestBody,
  type TagCategory,
} from "../shared/types.js";
import {
  ANALYSIS_JSON_SCHEMA,
  ANALYSIS_SYSTEM_INSTRUCTION,
  REFINE_JSON_SCHEMA,
  buildAnalyzeUserPrompt,
  buildRefineUserPrompt,
} from "./prompts.js";
import { analyzeImageLocally, refinePromptsLocally } from "./local-vision.js";
import { ensureProxyDispatcher } from "./proxy.js";
import {
  fetchPublicImageAsBase64,
  normalizeBase64Image,
} from "./url-fetcher.js";

export const SUPPORTED_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

export const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_MODEL &&
  (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(
    process.env.GEMINI_MODEL
  )
    ? process.env.GEMINI_MODEL
    : "gemini-4-hydrogen";

export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function extractGeminiSdkError(
  err: unknown,
  activeProxy: string | null
): AppError {
  if (err instanceof AppError) return err;

  const anyErr = err as {
    status?: number;
    statusCode?: number;
    body?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };

  const status = anyErr?.statusCode || anyErr?.status || 502;
  const rawBody = typeof anyErr?.body === "string" ? anyErr.body : "";
  const rawMessage = anyErr?.message || String(err);

  let apiMessage = "";
  let apiReason = "";
  if (rawBody) {
    try {
      const parsedRaw = JSON.parse(rawBody) as unknown;
      const parsed = (
        Array.isArray(parsedRaw) ? parsedRaw[0] : parsedRaw
      ) as {
        error?: {
          message?: string;
          status?: string;
          details?: Array<{ reason?: string }>;
        };
      };
      apiMessage = parsed?.error?.message || "";
      apiReason =
        parsed?.error?.details?.find((d) => d.reason)?.reason ||
        parsed?.error?.status ||
        "";
    } catch {
      apiMessage = rawBody.slice(0, 260);
    }
  }

  if (
    rawMessage.includes("fetch failed") ||
    rawMessage.includes("Unable to make request") ||
    anyErr?.cause?.code === "ECONNREFUSED" ||
    anyErr?.cause?.code === "ETIMEDOUT" ||
    anyErr?.cause?.code === "ENOTFOUND"
  ) {
    const proxyHint = activeProxy
      ? `当前代理：${activeProxy}（请确认代理软件运行正常，或切换为国内视觉接口如硅基流动/通义千问）`
      : "未检测到系统代理（如果您需要代理访问 Google Gemini，请在「API 设置」填写网络代理地址，或切换为硅基流动/通义千问等国内兼容接口）";
    const detail = anyErr?.cause?.message || anyErr?.cause?.code || rawMessage;
    return new AppError(
      `无法连接 AI 视觉接口：${detail}。${proxyHint}`,
      502,
      "NETWORK_FETCH_FAILED"
    );
  }

  if (
    apiReason === "API_KEY_INVALID" ||
    apiMessage.toLowerCase().includes("api key not valid") ||
    status === 401
  ) {
    return new AppError(
      `API Key 无效或未授权，请检查「API 设置」中的密钥是否正确。（${apiMessage || status}）`,
      401,
      "INVALID_API_KEY"
    );
  }

  if (status === 403) {
    return new AppError(
      `接口拒绝访问（403）：${apiMessage || "请检查 API Key 权限、账单或所在地区代理节点。"}`,
      403,
      "PERMISSION_DENIED"
    );
  }

  if (status === 404) {
    return new AppError(
      `当前接口不支持所选模型或路径（404）：${apiMessage || "请在「API 设置」中更换模型或检查 Base URL。"}`,
      404,
      "MODEL_NOT_FOUND"
    );
  }

  if (status === 429) {
    return new AppError(
      `API 请求频率或配额已达上限（429）：${apiMessage || "请稍后重试或切换为 gemini-3.5-flash-lite。"}`,
      429,
      "RATE_LIMITED"
    );
  }

  return new AppError(
    `AI 接口调用失败 (${status})：${apiMessage || rawMessage}`,
    status >= 400 && status < 600 ? status : 502,
    "UPSTREAM_API_ERROR"
  );
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new AppError(
      "AI 返回的 JSON 结构无效，请重试或更换模型。",
      502,
      "INVALID_AI_JSON"
    );
  }
}

export function normalizeAndValidateAnalysis(
  raw: unknown,
  aspectRatio: string
): AIAnalysisPayload {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const str = (val: unknown, fallback = "") =>
    typeof val === "string" ? val.trim() : fallback;

  const promptEn = str(obj.promptEn);
  const promptZh = str(obj.promptZh);
  if (!promptEn && !promptZh) {
    throw new AppError(
      "AI 未返回有效的提示词内容，请重试或切换视觉模型。",
      502,
      "INVALID_AI_JSON"
    );
  }

  const rawBd = (
    obj.breakdown && typeof obj.breakdown === "object" ? obj.breakdown : {}
  ) as Record<string, unknown>;

  const validCats = new Set<string>(TAG_CATEGORIES);
  const rawTags = Array.isArray(obj.tags) ? obj.tags : [];
  const tags = rawTags
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const t = item as Record<string, unknown>;
      const catRaw = str(t.category, "detail").toLowerCase();
      const category = (
        validCats.has(catRaw) ? catRaw : "detail"
      ) as TagCategory;
      const zh = str(t.zh);
      const en = str(t.en);
      if (!zh && !en) return null;
      return { category, zh: zh || en, en: en || zh };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 18);

  while (tags.length < 3) {
    tags.push({
      category: "style",
      zh: "精细视觉细节",
      en: "detailed visual composition",
    });
  }

  const rawPalette = Array.isArray(obj.palette) ? obj.palette : [];
  const palette = rawPalette
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const c = item as Record<string, unknown>;
      const hexRaw = str(c.hex, "#6366F1");
      const hex = /^#[0-9a-fA-F]{3,8}$/.test(hexRaw) ? hexRaw : "#6366F1";
      return {
        hex,
        nameZh: str(c.nameZh, hex),
        nameEn: str(c.nameEn, hex),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 6);

  while (palette.length < 3) {
    palette.push({ hex: "#27272A", nameZh: "深炭灰", nameEn: "Charcoal" });
  }

  const candidate = {
    titleZh: str(obj.titleZh, "AI 识图提示词"),
    titleEn: str(obj.titleEn, "AI Image Prompt"),
    promptZh: promptZh || promptEn,
    promptEn: promptEn || promptZh,
    shortPromptZh: str(obj.shortPromptZh, (promptZh || promptEn).slice(0, 60)),
    shortPromptEn: str(
      obj.shortPromptEn,
      (promptEn || promptZh).split(/[.,;]/)[0] || promptEn
    ),
    negativePromptZh: str(
      obj.negativePromptZh,
      "低分辨率，模糊，畸变，水印，文字遮挡"
    ),
    negativePromptEn: str(
      obj.negativePromptEn,
      "low resolution, blurry, distorted anatomy, watermark, text clutter"
    ),
    midjourneyParams: str(obj.midjourneyParams, `--ar ${aspectRatio} --v 6.1`),
    breakdown: {
      subjectZh: str(rawBd.subjectZh, "见完整中文提示词"),
      subjectEn: str(rawBd.subjectEn, "See full English prompt"),
      styleZh: str(rawBd.styleZh, "见完整中文提示词"),
      styleEn: str(rawBd.styleEn, "See full English prompt"),
      compositionZh: str(rawBd.compositionZh, "见完整中文提示词"),
      compositionEn: str(rawBd.compositionEn, "See full English prompt"),
      lightingZh: str(rawBd.lightingZh, "见完整中文提示词"),
      lightingEn: str(rawBd.lightingEn, "See full English prompt"),
      colorMoodZh: str(rawBd.colorMoodZh, "见完整中文提示词"),
      colorMoodEn: str(rawBd.colorMoodEn, "See full English prompt"),
    },
    tags,
    palette,
  };

  return AIAnalysisPayloadSchema.parse(candidate);
}

function resolveGeminiConfig(providerConfig?: ProviderConfig): {
  apiKey: string;
  model: string;
  baseUrl?: string;
} {
  const apiKey =
    providerConfig?.apiKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  if (!apiKey) {
    throw new AppError(
      "请先配置 API Key：点击右上角「API 设置」输入您的 Gemini API Key（或切换为 OpenAI 兼容视觉接口），也可以在服务端 .env 中配置 GEMINI_API_KEY。",
      401,
      "NO_API_KEY"
    );
  }

  const requestedModel = providerConfig?.model?.trim();
  const model =
    requestedModel &&
    (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(requestedModel)
      ? requestedModel
      : DEFAULT_GEMINI_MODEL;

  const rawBaseUrl = providerConfig?.baseUrl?.trim();
  let baseUrl: string | undefined;
  if (rawBaseUrl) {
    try {
      const parsed = new URL(rawBaseUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
      baseUrl = rawBaseUrl.replace(/\/+$/, "");
    } catch {
      throw new AppError(
        "Gemini 自定义 Base URL 格式无效，必须以 http:// 或 https:// 开头。",
        400,
        "INVALID_BASE_URL"
      );
    }
  }

  return { apiKey, model, baseUrl };
}

async function runGeminiInteraction(params: {
  apiKey: string;
  model: string;
  baseUrl?: string;
  activeProxy: string | null;
  systemInstruction: string;
  input:
    | string
    | Array<
        | { type: "text"; text: string }
        | {
            type: "image";
            data: string;
            mime_type: string;
            resolution?: "low" | "medium" | "high" | "ultra_high";
          }
      >;
  schema: Record<string, unknown>;
  thinkingLevel?: "low" | "medium" | "high";
}): Promise<string> {
  const client = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: {
      timeout: 90_000,
      ...(params.baseUrl ? { baseUrl: params.baseUrl } : {}),
    },
  });
  const isGemini4 = params.model.startsWith("gemini-4");

  try {
    const interaction = await client.interactions.create({
      model: params.model,
      system_instruction: params.systemInstruction,
      input: params.input,
      store: false,
      ...(isGemini4 && params.thinkingLevel
        ? {
            generation_config: {
              thinking_level: params.thinkingLevel,
            },
          }
        : {}),
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: params.schema,
      },
    });

    if (!interaction.output_text) {
      throw new AppError(
        `Gemini 未返回有效文本结果（状态: ${interaction.status}）。`,
        502,
        "EMPTY_AI_RESPONSE"
      );
    }
    return interaction.output_text;
  } catch (err) {
    throw extractGeminiSdkError(err, params.activeProxy);
  }
}

async function runOpenAICompatibleVision(params: {
  config: ProviderConfig;
  activeProxy: string | null;
  systemInstruction: string;
  userText: string;
  image?: { base64: string; mimeType: string };
}): Promise<{ text: string; model: string }> {
  const apiKey = params.config.apiKey?.trim() || "";
  const baseUrlRaw =
    params.config.baseUrl?.trim() || "https://api.openai.com/v1";
  const model = params.config.model?.trim() || "gpt-4o-mini";

  let parsedBase: URL;
  try {
    parsedBase = new URL(baseUrlRaw);
  } catch {
    throw new AppError("自定义 Base URL 格式无效。", 400, "INVALID_BASE_URL");
  }
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    throw new AppError(
      "Base URL 必须以 http:// 或 https:// 开头。",
      400,
      "INVALID_BASE_URL"
    );
  }

  const endpoint = `${baseUrlRaw.replace(/\/+$/, "")}/chat/completions`;
  const userContent = params.image
    ? [
        { type: "text", text: params.userText },
        {
          type: "image_url",
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.base64}`,
          },
        },
      ]
    : params.userText;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const sendRequest = async (useJsonMode: boolean) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    try {
      return await fetch(endpoint, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.4,
          ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: params.systemInstruction },
            { role: "user", content: userContent },
          ],
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AppError(
        `无法连接兼容视觉接口 (${endpoint})：${msg}。${
          params.activeProxy
            ? `当前代理：${params.activeProxy}`
            : "如需代理请在「API 设置」填写代理地址。"
        }`,
        502,
        "NETWORK_FETCH_FAILED"
      );
    } finally {
      clearTimeout(timeout);
    }
  };

  let res = await sendRequest(true);
  if (res.status === 400) {
    res = await sendRequest(false);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new AppError(
      `兼容视觉接口返回错误 (${res.status}): ${errText.slice(0, 260) || res.statusText}`,
      res.status >= 400 && res.status < 500 ? res.status : 502,
      res.status === 401 ? "INVALID_API_KEY" : "UPSTREAM_API_ERROR"
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const msgContent = data.choices?.[0]?.message?.content;
  const text =
    typeof msgContent === "string"
      ? msgContent
      : Array.isArray(msgContent)
        ? msgContent.map((p) => p.text ?? "").join("")
        : "";

  if (!text.trim()) {
    throw new AppError(
      "视觉模型未返回内容，请检查模型是否支持图像输入。",
      502,
      "EMPTY_AI_RESPONSE"
    );
  }

  return { text, model };
}

export async function analyzeImageToPrompt(
  body: AnalyzeRequestBody
): Promise<PromptAnalysisResult> {
  const activeProxy = ensureProxyDispatcher(body.providerConfig?.proxyUrl);

  let imageData: { base64: string; mimeType: string };

  if (body.imageBase64) {
    imageData = normalizeBase64Image({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
    });
  } else if (body.imageUrl) {
    const fetched = await fetchPublicImageAsBase64(body.imageUrl);
    imageData = { base64: fetched.base64, mimeType: fetched.mimeType };
  } else {
    throw new AppError(
      "请先上传图片或提供有效的图片链接。",
      400,
      "MISSING_IMAGE"
    );
  }

  const aspectRatio = body.aspectRatioHint?.trim() || "1:1";
  const userPrompt = buildAnalyzeUserPrompt({
    style: body.style,
    detailLevel: body.detailLevel,
    aspectRatio,
    customFocus: body.customFocus,
  });

  const requestedProvider = body.providerConfig?.provider;
  const hasAnyGeminiKey = Boolean(
    body.providerConfig?.apiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim()
  );

  // Use free local zero-key AI when explicitly selected OR when no cloud key is configured
  const provider =
    requestedProvider === "local" ||
    (!requestedProvider && !hasAnyGeminiKey)
      ? "local"
      : requestedProvider || "gemini";

  if (provider === "local") {
    return analyzeImageLocally({
      base64: imageData.base64,
      mimeType: imageData.mimeType,
      style: body.style,
      detailLevel: body.detailLevel,
      aspectRatio,
      customFocus: body.customFocus,
    });
  }

  let rawOutput: string;
  let providerUsed = "Gemini";
  let modelUsed = DEFAULT_GEMINI_MODEL;

  if (provider === "openai-compatible") {
    const schemaInstruction = `${ANALYSIS_SYSTEM_INSTRUCTION}\n\nYou MUST output strictly a valid JSON object matching this schema:\n${JSON.stringify(ANALYSIS_JSON_SCHEMA)}`;
    const result = await runOpenAICompatibleVision({
      config: body.providerConfig!,
      activeProxy,
      systemInstruction: schemaInstruction,
      userText: userPrompt,
      image: imageData,
    });
    rawOutput = result.text;
    providerUsed = "OpenAI-Compatible";
    modelUsed = result.model;
  } else {
    const { apiKey, model, baseUrl } = resolveGeminiConfig(body.providerConfig);
    modelUsed = model;
    rawOutput = await runGeminiInteraction({
      apiKey,
      model,
      baseUrl,
      activeProxy,
      systemInstruction: ANALYSIS_SYSTEM_INSTRUCTION,
      input: [
        { type: "text", text: userPrompt },
        {
          type: "image",
          data: imageData.base64,
          mime_type: imageData.mimeType,
          resolution: body.detailLevel === "master" ? "high" : "medium",
        },
      ],
      schema: ANALYSIS_JSON_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: body.detailLevel === "master" ? "medium" : "low",
    });
  }

  const parsedJson = extractJsonObject(rawOutput);
  const validated = normalizeAndValidateAnalysis(parsedJson, aspectRatio);

  return {
    ...validated,
    aspectRatio,
    providerUsed,
    modelUsed,
    isDemo: false,
    analyzedAt: new Date().toISOString(),
  };
}

const RefineResponseSchema = z.object({
  promptZh: z.string(),
  promptEn: z.string(),
});

export async function refineBilingualPrompts(
  body: RefineRequestBody
): Promise<{ promptZh: string; promptEn: string }> {
  const activeProxy = ensureProxyDispatcher(body.providerConfig?.proxyUrl);
  const requestedProvider = body.providerConfig?.provider;
  const hasAnyGeminiKey = Boolean(
    body.providerConfig?.apiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim()
  );
  const provider =
    requestedProvider === "local" ||
    (!requestedProvider && !hasAnyGeminiKey)
      ? "local"
      : requestedProvider || "gemini";

  if (provider === "local") {
    return refinePromptsLocally(body);
  }

  const userPrompt = buildRefineUserPrompt(body);

  let rawOutput: string;
  if (provider === "openai-compatible") {
    const result = await runOpenAICompatibleVision({
      config: body.providerConfig!,
      activeProxy,
      systemInstruction: `${ANALYSIS_SYSTEM_INSTRUCTION}\nOutput ONLY JSON with "promptZh" and "promptEn".`,
      userText: userPrompt,
    });
    rawOutput = result.text;
  } else {
    const { apiKey, model, baseUrl } = resolveGeminiConfig(body.providerConfig);
    rawOutput = await runGeminiInteraction({
      apiKey,
      model,
      baseUrl,
      activeProxy,
      systemInstruction: ANALYSIS_SYSTEM_INSTRUCTION,
      input: userPrompt,
      schema: REFINE_JSON_SCHEMA as unknown as Record<string, unknown>,
      thinkingLevel: "low",
    });
  }

  const parsedJson = extractJsonObject(rawOutput);
  return RefineResponseSchema.parse(parsedJson);
}
