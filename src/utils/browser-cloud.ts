import {
  AIAnalysisPayloadSchema,
  TAG_CATEGORIES,
  type AnalyzeRequestBody,
  type PromptAnalysisResult,
  type RefineRequestBody,
  type TagCategory,
} from "../../shared/types.js";

const SYSTEM_INSTRUCTION = `You are PromptLens, an expert AI visual director and prompt engineer. Reverse-engineer the image into ready-to-paste bilingual (Chinese & English) AI image generation prompts.
Return strictly a single JSON object with: titleZh, titleEn, promptZh, promptEn, shortPromptZh, shortPromptEn, negativePromptZh, negativePromptEn, midjourneyParams, breakdown ({subjectZh, subjectEn, styleZh, styleEn, compositionZh, compositionEn, lightingZh, lightingEn, colorMoodZh, colorMoodEn}), tags ([{category, zh, en}]), palette ([{hex, nameZh, nameEn}]).`;

function extractJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fence ? fence[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<
        string,
        unknown
      >;
    }
    throw new Error("AI 返回格式无法解析为 JSON，请重试");
  }
}

function normalizeBrowserCloudPayload(raw: Record<string, unknown>, aspectRatio: string) {
  const str = (v: unknown, fb = "") => (typeof v === "string" ? v.trim() : fb);
  const promptEn = str(raw.promptEn);
  const promptZh = str(raw.promptZh);
  if (!promptEn && !promptZh) {
    throw new Error("AI 未返回有效提示词，请重试");
  }
  const bd = (raw.breakdown && typeof raw.breakdown === "object"
    ? raw.breakdown
    : {}) as Record<string, unknown>;
  const validCats = new Set<string>(TAG_CATEGORIES);
  const tags = (Array.isArray(raw.tags) ? raw.tags : [])
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const t = item as Record<string, unknown>;
      const cat = str(t.category, "detail").toLowerCase();
      return {
        category: (validCats.has(cat) ? cat : "detail") as TagCategory,
        zh: str(t.zh) || str(t.en),
        en: str(t.en) || str(t.zh),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x && x.zh && x.en))
    .slice(0, 18);
  while (tags.length < 3) {
    tags.push({ category: "style", zh: "精细细节", en: "detailed visuals" });
  }
  const palette = (Array.isArray(raw.palette) ? raw.palette : [])
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const c = item as Record<string, unknown>;
      const hex = /^#[0-9a-fA-F]{3,8}$/.test(str(c.hex)) ? str(c.hex) : "#6366F1";
      return { hex, nameZh: str(c.nameZh, hex), nameEn: str(c.nameEn, hex) };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(0, 6);
  while (palette.length < 3) {
    palette.push({ hex: "#27272A", nameZh: "深炭灰", nameEn: "Charcoal" });
  }

  return AIAnalysisPayloadSchema.parse({
    titleZh: str(raw.titleZh, "AI 识图提示词"),
    titleEn: str(raw.titleEn, "AI Image Prompt"),
    promptZh: promptZh || promptEn,
    promptEn: promptEn || promptZh,
    shortPromptZh: str(raw.shortPromptZh, (promptZh || promptEn).slice(0, 60)),
    shortPromptEn: str(raw.shortPromptEn, (promptEn || promptZh).split(/[.,;]/)[0]),
    negativePromptZh: str(raw.negativePromptZh, "低分辨率，模糊，畸变，水印"),
    negativePromptEn: str(raw.negativePromptEn, "low resolution, blurry, watermark"),
    midjourneyParams: str(raw.midjourneyParams, `--ar ${aspectRatio} --v 6.1`),
    breakdown: {
      subjectZh: str(bd.subjectZh, "见完整中文提示词"),
      subjectEn: str(bd.subjectEn, "See full English prompt"),
      styleZh: str(bd.styleZh, "见完整中文提示词"),
      styleEn: str(bd.styleEn, "See full English prompt"),
      compositionZh: str(bd.compositionZh, "见完整中文提示词"),
      compositionEn: str(bd.compositionEn, "See full English prompt"),
      lightingZh: str(bd.lightingZh, "见完整中文提示词"),
      lightingEn: str(bd.lightingEn, "See full English prompt"),
      colorMoodZh: str(bd.colorMoodZh, "见完整中文提示词"),
      colorMoodEn: str(bd.colorMoodEn, "See full English prompt"),
    },
    tags,
    palette,
  });
}

export async function analyzeWithCloudInBrowser(
  body: AnalyzeRequestBody
): Promise<PromptAnalysisResult> {
  const cfg = body.providerConfig;
  const aspectRatio = body.aspectRatioHint || "1:1";
  const promptText = `Analyze this image and return strictly JSON matching the schema. Style: ${body.style}, Detail: ${body.detailLevel}, Aspect Ratio: ${aspectRatio}${body.customFocus ? `, Focus: ${body.customFocus}` : ""}.`;

  if (cfg?.provider === "openai-compatible") {
    const baseUrl = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = cfg.model || "gpt-4o-mini";
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          {
            role: "user",
            content: [
              { type: "text", text: promptText },
              {
                type: "image_url",
                image_url: {
                  url: `data:${body.mimeType || "image/png"};base64,${body.imageBase64}`,
                },
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`接口错误 (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content || "";
    const normalized = normalizeBrowserCloudPayload(extractJson(text), aspectRatio);
    return {
      ...normalized,
      aspectRatio,
      providerUsed: "OpenAI-Compatible",
      modelUsed: model,
      isDemo: false,
      analyzedAt: new Date().toISOString(),
    };
  }

  const apiKey = cfg?.apiKey?.trim();
  if (!apiKey) {
    throw new Error("请填写 Gemini API Key 或切换为「本地免费 AI (免 Key)」");
  }
  const model = cfg?.model || "gemini-4-hydrogen";
  const baseUrl = (cfg?.baseUrl || "https://generativelanguage.googleapis.com").replace(
    /\/+$/,
    ""
  );
  const res = await fetch(`${baseUrl}/v1/interactions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      input: [
        { type: "text", text: promptText },
        {
          type: "image",
          data: body.imageBase64,
          mime_type: body.mimeType || "image/png",
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Gemini 错误 (${res.status}): ${(await res.text()).slice(0, 220)}`);
  }
  const interaction = (await res.json()) as {
    output_text?: string;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  const outputText =
    interaction.output_text ||
    interaction.steps
      ?.filter((s) => s.type === "model_output")
      .flatMap((s) => s.content || [])
      .filter((c) => c.type === "text")
      .map((c) => c.text || "")
      .join("") ||
    "";
  const normalized = normalizeBrowserCloudPayload(extractJson(outputText), aspectRatio);
  return {
    ...normalized,
    aspectRatio,
    providerUsed: "Gemini",
    modelUsed: model,
    isDemo: false,
    analyzedAt: new Date().toISOString(),
  };
}

export async function refineWithCloudInBrowser(
  body: RefineRequestBody
): Promise<{ promptZh: string; promptEn: string }> {
  const cfg = body.providerConfig;
  const userText = `Direction: ${body.direction}. Instruction: ${body.instruction}. Chinese: ${body.promptZh}\nEnglish: ${body.promptEn}\nReturn JSON {"promptZh":"...","promptEn":"..."}.`;

  if (cfg?.provider === "openai-compatible") {
    const baseUrl = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model || "gpt-4o-mini",
        messages: [
          { role: "system", content: "Return strictly JSON with promptZh and promptEn." },
          { role: "user", content: userText },
        ],
      }),
    });
    if (!res.ok) throw new Error(`接口错误 (${res.status})`);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const obj = extractJson(data.choices?.[0]?.message?.content || "");
    return {
      promptZh: String(obj.promptZh || body.promptZh),
      promptEn: String(obj.promptEn || body.promptEn),
    };
  }

  const apiKey = cfg?.apiKey?.trim();
  if (!apiKey) throw new Error("请填写 Gemini API Key 或切换为免费本地 AI");
  const baseUrl = (cfg?.baseUrl || "https://generativelanguage.googleapis.com").replace(
    /\/+$/,
    ""
  );
  const res = await fetch(`${baseUrl}/v1/interactions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model: cfg?.model || "gemini-4-hydrogen",
      store: false,
      input: userText,
      response_format: { type: "text", mime_type: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(`Gemini 错误 (${res.status})`);
  const interaction = (await res.json()) as {
    output_text?: string;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  const outputText =
    interaction.output_text ||
    interaction.steps
      ?.filter((s) => s.type === "model_output")
      .flatMap((s) => s.content || [])
      .filter((c) => c.type === "text")
      .map((c) => c.text || "")
      .join("") ||
    "";
  const obj = extractJson(outputText);
  return {
    promptZh: String(obj.promptZh || body.promptZh),
    promptEn: String(obj.promptEn || body.promptEn),
  };
}
