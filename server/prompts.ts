import type { DetailLevel, PromptStyle } from "../shared/types.js";

const STYLE_INSTRUCTIONS: Record<PromptStyle, string> = {
  universal:
    "Universal Natural-Language Prompt (ideal for Gemini Nano Banana, Flux, GPT Image, Jimeng/即梦, Kling/可灵): Write rich, cohesive, descriptive visual prose organized from subject -> action/pose -> environment -> composition/camera -> lighting -> color/texture -> artistic medium.",
  midjourney:
    "Midjourney v6/v7 Style: Use concise, vivid, comma-separated English visual descriptors and photographic/artistic phrases (no conversational filler like 'This image shows...'). Include lens/camera/lighting/style cues. In midjourneyParams provide recommended flags such as '--ar W:H --v 6.1 --stylize 250' (use --style raw for photorealistic images). For promptZh, provide parallel comma-separated Chinese visual phrases matching the same structure.",
  stable_diffusion:
    "Stable Diffusion XL / Flux Hybrid Style: Combine crisp quality & style tags with precise scene phrasing, using clean comma-separated prompt clauses and optional subtle emphasis where helpful (e.g. 'masterpiece, ultra-detailed' only when appropriate, plus specific material/lighting tokens). Provide a strong, targeted negativePromptEn and negativePromptZh.",
  concise:
    "Concise Core Prompt Mode: Distill the image into its essential, high-impact visual core (subject + key style + lighting + mood) in 1-2 tight sentences or ~15-25 high-signal keywords.",
};

const DETAIL_INSTRUCTIONS: Record<DetailLevel, string> = {
  concise: "Keep main prompts concise (around 25-45 words in EN, 35-65 characters in ZH) and generate 5-7 tags.",
  standard: "Provide balanced, richly descriptive main prompts (around 60-110 words in EN, 80-150 characters in ZH) and 8-12 tags.",
  master:
    "Provide exhaustive, master-grade art-director prompt reconstruction (around 120-200 words in EN, 160-280 characters in ZH) capturing micro-textures, optics, depth layers, color temperature, and rendering nuances, plus 12-16 tags.",
};

export const ANALYSIS_SYSTEM_INSTRUCTION = `You are PromptLens, an expert AI visual director, photographer, and prompt engineer specializing in reverse-engineering images into production-ready prompts for AI image generators.

Rules:
1. Observe ONLY what is visibly present or clearly implied aesthetically in the image (subject, pose, outfit, setting, framing, camera angle, depth of field, light direction/color, palette, medium, brushwork/render style, textures, and mood).
2. Never include filler phrases like "This image depicts", "In this picture", "一张图片展示了", or "画面中可以看到". Start directly with the visual subject/scene as a ready-to-paste image generation prompt.
3. Produce BOTH fluent, idiomatic English (promptEn) AND fluent, idiomatic Chinese (promptZh) that preserve equal visual fidelity and artistic precision. Chinese prompts should use native Chinese visual/photography/art terminology (e.g. 体积轮廓光、浅景深、电影感调色、工笔重彩、哑光质感) suitable for Chinese image tools (即梦、可灵、通义万相) as well as human comprehension.
4. Keep tag items short and punchy (2-5 words in EN, 2-8 characters in ZH) so users can click to copy or append individual descriptors.
5. Extract 4 to 5 accurate dominant/accent hex colors (#RRGGBB) observed in the image with descriptive bilingual color names.
6. Return valid JSON strictly matching the required schema.`;

export function buildAnalyzeUserPrompt(options: {
  style: PromptStyle;
  detailLevel: DetailLevel;
  aspectRatio: string;
  customFocus?: string;
}): string {
  const focusLine = options.customFocus?.trim()
    ? `\nAdditional user focus / intent: "${options.customFocus.trim()}" — prioritize and emphasize these aspects accurately if present.`
    : "";

  return `Analyze the attached image and reverse-engineer a complete bilingual (Chinese & English) AI image prompt suite.

Target Prompt Style: ${STYLE_INSTRUCTIONS[options.style]}
Detail Depth: ${DETAIL_INSTRUCTIONS[options.detailLevel]}
Detected Image Aspect Ratio: ${options.aspectRatio} (use '--ar ${options.aspectRatio}' inside midjourneyParams unless a standard ratio fits better).${focusLine}

Return a single JSON object matching the exact schema.`;
}

export const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  properties: {
    titleZh: {
      type: "string",
      description: "Short evocative Chinese title summarizing the image (4-14 chars).",
    },
    titleEn: {
      type: "string",
      description: "Short evocative English title summarizing the image (2-6 words).",
    },
    promptZh: {
      type: "string",
      description: "Complete, ready-to-copy Chinese image generation prompt.",
    },
    promptEn: {
      type: "string",
      description: "Complete, ready-to-copy English image generation prompt.",
    },
    shortPromptZh: {
      type: "string",
      description: "One-sentence condensed Chinese prompt (15-40 chars).",
    },
    shortPromptEn: {
      type: "string",
      description: "One-sentence condensed English prompt (10-25 words).",
    },
    negativePromptZh: {
      type: "string",
      description: "Targeted Chinese negative prompt listing artifacts/styles to avoid.",
    },
    negativePromptEn: {
      type: "string",
      description: "Targeted English negative prompt listing artifacts/styles to avoid.",
    },
    midjourneyParams: {
      type: "string",
      description: "Recommended Midjourney parameters string, e.g. '--ar 3:4 --v 6.1 --stylize 250'.",
    },
    breakdown: {
      type: "object",
      properties: {
        subjectZh: { type: "string", description: "Subject, pose, expression, clothing, key objects in Chinese." },
        subjectEn: { type: "string", description: "Subject, pose, expression, clothing, key objects in English." },
        styleZh: { type: "string", description: "Art medium, visual style, rendering or photographic genre in Chinese." },
        styleEn: { type: "string", description: "Art medium, visual style, rendering or photographic genre in English." },
        compositionZh: { type: "string", description: "Framing, perspective, focal length feel, depth of field in Chinese." },
        compositionEn: { type: "string", description: "Framing, perspective, focal length feel, depth of field in English." },
        lightingZh: { type: "string", description: "Light sources, shadows, reflections, atmosphere in Chinese." },
        lightingEn: { type: "string", description: "Light sources, shadows, reflections, atmosphere in English." },
        colorMoodZh: { type: "string", description: "Color harmony, textures, emotional tone in Chinese." },
        colorMoodEn: { type: "string", description: "Color harmony, textures, emotional tone in English." },
      },
      required: [
        "subjectZh",
        "subjectEn",
        "styleZh",
        "styleEn",
        "compositionZh",
        "compositionEn",
        "lightingZh",
        "lightingEn",
        "colorMoodZh",
        "colorMoodEn",
      ],
    },
    tags: {
      type: "array",
      description: "Modular bilingual prompt descriptors grouped by visual dimension.",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: ["subject", "style", "composition", "lighting", "color", "detail", "mood"],
          },
          zh: { type: "string" },
          en: { type: "string" },
        },
        required: ["category", "zh", "en"],
      },
    },
    palette: {
      type: "array",
      description: "4-5 dominant and accent colors extracted from the image.",
      items: {
        type: "object",
        properties: {
          hex: { type: "string", description: "Hex color code like #1A2B3C" },
          nameZh: { type: "string" },
          nameEn: { type: "string" },
        },
        required: ["hex", "nameZh", "nameEn"],
      },
    },
  },
  required: [
    "titleZh",
    "titleEn",
    "promptZh",
    "promptEn",
    "shortPromptZh",
    "shortPromptEn",
    "negativePromptZh",
    "negativePromptEn",
    "midjourneyParams",
    "breakdown",
    "tags",
    "palette",
  ],
} as const;

export const REFINE_JSON_SCHEMA = {
  type: "object",
  properties: {
    promptZh: { type: "string", description: "Refined or translated Chinese prompt." },
    promptEn: { type: "string", description: "Refined or translated English prompt." },
  },
  required: ["promptZh", "promptEn"],
} as const;

export function buildRefineUserPrompt(params: {
  promptZh: string;
  promptEn: string;
  instruction: string;
  direction: "enhance" | "sync_zh_to_en" | "sync_en_to_zh";
  style: PromptStyle;
}): string {
  const modeNote =
    params.direction === "sync_zh_to_en"
      ? "Translate and adapt the Chinese prompt accurately into an idiomatic, high-quality English AI image prompt, keeping promptZh clean and polished."
      : params.direction === "sync_en_to_zh"
        ? "Translate and adapt the English prompt accurately into an idiomatic, high-quality Chinese AI image prompt, keeping promptEn clean and polished."
        : `Enhance and refine BOTH the Chinese and English prompts according to the user's instruction, keeping both languages faithfully aligned.`;

  return `${modeNote}

Target Prompt Style: ${STYLE_INSTRUCTIONS[params.style]}
User Instruction: ${params.instruction || "Polish clarity, visual richness, and prompt usability."}

Current Chinese Prompt:
${params.promptZh}

Current English Prompt:
${params.promptEn}

Return JSON with "promptZh" and "promptEn" only (no preamble or explanation).`;
}
