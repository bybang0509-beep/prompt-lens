import fs from "node:fs";
import path from "node:path";
import {
  AutoProcessor,
  Florence2ForConditionalGeneration,
  RawImage,
  type Tensor,
  env,
  pipeline,
} from "@huggingface/transformers";
import type {
  ColorSwatch,
  DetailLevel,
  PromptAnalysisResult,
  PromptStyle,
  PromptTag,
  RefineRequestBody,
} from "../shared/types.js";
import { ensureProxyDispatcher } from "./proxy.js";

const FLORENCE_MODEL_ID = "onnx-community/Florence-2-base";
const EN_ZH_MODEL_ID = "Xenova/opus-mt-en-zh";
const ZH_EN_MODEL_ID = "Xenova/opus-mt-zh-en";

function resolveModelCacheDir(): string {
  if (process.env.PROMPTLENS_MODEL_DIR?.trim()) {
    return process.env.PROMPTLENS_MODEL_DIR.trim();
  }
  for (const drive of ["D:", "E:", "F:"]) {
    if (fs.existsSync(`${drive}\\`)) {
      return `${drive}\\prompt-lens-models`;
    }
  }
  return path.resolve(process.cwd(), ".model-cache");
}

const MODEL_CACHE_DIR = resolveModelCacheDir();

function configureTransformersEnv(): void {
  env.cacheDir = MODEL_CACHE_DIR;
  env.allowLocalModels = true;
  const defaultHost =
    process.platform === "win32"
      ? "https://hf-mirror.com/"
      : "https://huggingface.co/";
  env.remoteHost = process.env.HF_ENDPOINT?.trim() || defaultHost;
}

type FlorenceProcessor = Awaited<ReturnType<typeof AutoProcessor.from_pretrained>> & {
  construct_prompts(task: string): string | string[];
  batch_decode(sequences: Tensor | number[][], options?: { skip_special_tokens?: boolean }): string[];
  post_process_generation(text: string, task: string, size: [number, number]): Record<string, unknown>;
};

type FlorenceBundle = {
  model: Awaited<ReturnType<typeof Florence2ForConditionalGeneration.from_pretrained>>;
  processor: FlorenceProcessor;
};

type TranslationPipeline = Awaited<ReturnType<typeof pipeline>>;

let localStatus: "idle" | "loading" | "ready" = "idle";
let florencePromise: Promise<FlorenceBundle> | null = null;
let enZhPromise: Promise<TranslationPipeline> | null = null;
let zhEnPromise: Promise<TranslationPipeline> | null = null;

export function getLocalModelState(): {
  status: "idle" | "loading" | "ready";
  cached: boolean;
} {
  const cached = fs.existsSync(
    path.join(
      MODEL_CACHE_DIR,
      "onnx-community",
      "Florence-2-base",
      "onnx",
      "decoder_model_merged_q4.onnx"
    )
  );
  return { status: localStatus, cached };
}

async function getFlorence(): Promise<FlorenceBundle> {
  if (!florencePromise) {
    configureTransformersEnv();
    ensureProxyDispatcher();
    localStatus = "loading";
    florencePromise = (async () => {
      try {
        const [model, processor] = await Promise.all([
          Florence2ForConditionalGeneration.from_pretrained(FLORENCE_MODEL_ID, {
            dtype: {
              embed_tokens: "fp16",
              vision_encoder: "fp16",
              encoder_model: "q4",
              decoder_model_merged: "q4",
            },
          }),
          AutoProcessor.from_pretrained(FLORENCE_MODEL_ID) as Promise<FlorenceProcessor>,
        ]);
        localStatus = "ready";
        return { model, processor };
      } catch (err) {
        florencePromise = null;
        localStatus = "idle";
        throw err;
      }
    })();
  }
  return florencePromise;
}

async function getEnZhTranslator(): Promise<TranslationPipeline> {
  if (!enZhPromise) {
    configureTransformersEnv();
    ensureProxyDispatcher();
    enZhPromise = pipeline("translation", EN_ZH_MODEL_ID, {
      dtype: "q8",
    }).catch((err) => {
      enZhPromise = null;
      throw err;
    });
  }
  return enZhPromise;
}

export async function preloadLocalModels(): Promise<void> {
  await Promise.all([getFlorence(), getEnZhTranslator()]);
}

async function getZhEnTranslator(): Promise<TranslationPipeline> {
  if (!zhEnPromise) {
    configureTransformersEnv();
    ensureProxyDispatcher();
    zhEnPromise = pipeline("translation", ZH_EN_MODEL_ID, {
      dtype: "q8",
    }).catch((err) => {
      zhEnPromise = null;
      throw err;
    });
  }
  return zhEnPromise;
}

const VISUAL_LABEL_ZH_MAP: Record<string, string> = {
  person: "人物",
  man: "男性",
  woman: "女性",
  boy: "男孩",
  girl: "女孩",
  child: "儿童",
  human: "人物",
  face: "人脸",
  clothing: "服饰",
  dress: "连衣裙",
  jacket: "夹克",
  hat: "帽子",
  glasses: "眼镜",
  building: "建筑",
  buildings: "建筑群",
  skyscraper: "摩天大楼",
  house: "房屋",
  tower: "高塔",
  window: "窗户",
  door: "门",
  street: "街道",
  road: "道路",
  city: "城市",
  bridge: "桥梁",
  sky: "天空",
  cloud: "云层",
  mountain: "山脉",
  mountains: "群山",
  water: "水面",
  lake: "湖泊",
  sea: "大海",
  ocean: "海洋",
  river: "河流",
  tree: "树木",
  trees: "树林",
  flower: "花卉",
  plant: "植物",
  houseplant: "盆栽植物",
  "potted plant": "盆栽植物",
  branch: "枝条",
  grass: "草地",
  car: "汽车",
  vehicle: "车辆",
  bicycle: "自行车",
  motorcycle: "摩托车",
  boat: "船只",
  train: "列车",
  airplane: "飞机",
  cat: "猫咪",
  dog: "小狗",
  bird: "飞鸟",
  animal: "动物",
  table: "桌面",
  chair: "椅子",
  vase: "花瓶",
  bottle: "瓶子",
  cup: "杯子",
  book: "书籍",
  lamp: "灯具",
  light: "灯光",
  sign: "标牌",
  poster: "海报",
  food: "美食",
  sun: "太阳",
  moon: "月亮",
  star: "星辰",
};

function polishChineseText(text: string): string {
  return text
    .trim()
    .replace(/\s*,\s*/g, "，")
    .replace(/\s*\.\s*/g, "。")
    .replace(/\s*;\s*/g, "；")
    .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, "$1$2")
    .replace(/([\u4e00-\u9fa5])\1{2,}/g, "$1")
    .replace(/^(图像是|这张图像是|图像展示了一|图像显示|画面中是|画面展示了)\s*/u, "")
    .replace(/图像总体情绪是/gu, "整体氛围呈现")
    .replace(/图像设置在/gu, "场景位于")
    .replace(/，+/g, "，")
    .replace(/。+/g, "。")
    .trim();
}

async function translateLabelToZh(enLabel: string): Promise<string> {
  const lower = enLabel.trim().toLowerCase();
  if (VISUAL_LABEL_ZH_MAP[lower]) {
    return VISUAL_LABEL_ZH_MAP[lower];
  }
  const translated = await translateEnToZh(`There is a ${lower}.`);
  const cleaned = polishChineseText(translated)
    .replace(/^(这里有一个|这里有一只|这里有一座|这里有|这是一个|有一个|一只|一座)/u, "")
    .replace(/[。，,.]/g, "")
    .trim();
  // Guard against MarianMT single-word hallucinated repetition (e.g. "自动自动自动")
  if (!cleaned || /(.{1,4})\1{2,}/.test(cleaned)) {
    return enLabel;
  }
  return cleaned;
}

async function translateEnToZh(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  const translator = await getEnZhTranslator();
  const out = (await (translator as (input: string) => Promise<unknown>)(clean)) as Array<{
    translation_text?: string;
  }>;
  return polishChineseText(out?.[0]?.translation_text || clean);
}

async function translateZhToEn(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  const translator = await getZhEnTranslator();
  const out = (await (translator as (input: string) => Promise<unknown>)(clean)) as Array<{
    translation_text?: string;
  }>;
  return (out?.[0]?.translation_text || clean).trim();
}

const NAMED_COLORS: Array<{
  r: number;
  g: number;
  b: number;
  zh: string;
  en: string;
}> = [
  { r: 15, g: 18, b: 30, zh: "午夜墨黑", en: "Midnight Ink" },
  { r: 38, g: 45, b: 64, zh: "深石板灰", en: "Deep Slate" },
  { r: 72, g: 38, b: 92, zh: "暗夜紫", en: "Deep Plum" },
  { r: 128, g: 132, b: 142, zh: "中性冷灰", en: "Cool Neutral Gray" },
  { r: 238, g: 236, b: 230, zh: "暖米象牙", en: "Warm Ivory" },
  { r: 215, g: 68, b: 52, zh: "朱砂红", en: "Vermilion Red" },
  { r: 235, g: 148, b: 92, zh: "暖杏橙", en: "Warm Apricot" },
  { r: 235, g: 196, b: 94, zh: "琥珀金", en: "Amber Gold" },
  { r: 64, g: 146, b: 102, zh: "森林翠绿", en: "Forest Green" },
  { r: 24, g: 196, b: 232, zh: "电光青", en: "Electric Cyan" },
  { r: 142, g: 228, b: 248, zh: "冰雾天青", en: "Ice Mist Cyan" },
  { r: 46, g: 92, b: 168, zh: "钴蓝", en: "Cobalt Blue" },
  { r: 118, g: 76, b: 196, zh: "靛紫罗兰", en: "Indigo Violet" },
  { r: 224, g: 64, b: 146, zh: "霓虹洋红", en: "Neon Magenta" },
  { r: 148, g: 116, b: 92, zh: "陶土大地棕", en: "Earthy Clay" },
];

function matchColorName(r: number, g: number, b: number): { zh: string; en: string } {
  let best = NAMED_COLORS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of NAMED_COLORS) {
    const dist = (r - c.r) ** 2 + (g - c.g) ** 2 + (b - c.b) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return { zh: best.zh, en: best.en };
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

export async function extractPaletteFromRawImage(
  raw: RawImage
): Promise<ColorSwatch[]> {
  const thumb = await raw.rgb().resize(40, 40);
  const data = thumb.data;
  const buckets = new Map<
    string,
    { rSum: number; gSum: number; bSum: number; count: number }
  >();

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const qr = Math.floor(r / 32) * 32 + 16;
    const qg = Math.floor(g / 32) * 32 + 16;
    const qb = Math.floor(b / 32) * 32 + 16;
    const key = `${qr},${qg},${qb}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
  }

  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
  const selected: Array<{ r: number; g: number; b: number }> = [];

  for (const bucket of sorted) {
    const r = Math.round(bucket.rSum / bucket.count);
    const g = Math.round(bucket.gSum / bucket.count);
    const b = Math.round(bucket.bSum / bucket.count);
    const tooClose = selected.some(
      (s) => Math.hypot(r - s.r, g - s.g, b - s.b) < 46
    );
    if (!tooClose) {
      selected.push({ r, g, b });
      if (selected.length >= 5) break;
    }
  }

  while (selected.length < 3 && sorted.length > selected.length) {
    const bkt = sorted[selected.length];
    selected.push({
      r: Math.round(bkt.rSum / bkt.count),
      g: Math.round(bkt.gSum / bkt.count),
      b: Math.round(bkt.bSum / bkt.count),
    });
  }

  return selected.map(({ r, g, b }) => {
    const name = matchColorName(r, g, b);
    return {
      hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
      nameZh: name.zh,
      nameEn: name.en,
    };
  });
}

function cleanCaptionToPrompt(caption: string): string {
  return caption
    .trim()
    .replace(
      /^(the image is an?\s+|the image shows\s+|this image shows\s+|in this image,?\s*|the picture shows\s+|a photo of\s+|an image of\s+|this picture depicts\s+|the scene depicts\s+)/i,
      ""
    )
    .replace(/^(画面展示了|这张图片展示了|图中显示|照片中展示了|画面中可以看到|图像是一张|图像是)\s*/u, "")
    .trim();
}

function capitalizeFirst(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

async function runFlorenceTask(
  bundle: FlorenceBundle,
  image: RawImage,
  task: "<CAPTION>" | "<MORE_DETAILED_CAPTION>" | "<OD>",
  maxTokens: number
): Promise<unknown> {
  const prompts = bundle.processor.construct_prompts(task);
  const inputs = await bundle.processor(image, prompts);
  const genIds = (await bundle.model.generate({
    ...inputs,
    max_new_tokens: maxTokens,
  })) as Tensor;
  const decoded = bundle.processor.batch_decode(genIds, {
    skip_special_tokens: false,
  })[0];
  const parsed = bundle.processor.post_process_generation(
    decoded,
    task,
    image.size
  );
  return parsed?.[task];
}

function buildStyleAdaptedPrompts(params: {
  detailedEn: string;
  detailedZh: string;
  shortEn: string;
  shortZh: string;
  odLabelsEn: string[];
  odLabelsZh: string[];
  palette: ColorSwatch[];
  style: PromptStyle;
  detailLevel: DetailLevel;
  customFocus?: string;
}): { promptEn: string; promptZh: string } {
  const colorHintEn = params.palette
    .slice(0, 3)
    .map((c) => c.nameEn.toLowerCase())
    .join(" and ");
  const colorHintZh = params.palette
    .slice(0, 3)
    .map((c) => c.nameZh)
    .join("、");

  const baseEn = capitalizeFirst(cleanCaptionToPrompt(params.detailedEn));
  const baseZh = cleanCaptionToPrompt(params.detailedZh);
  const focusSuffixEn = params.customFocus?.trim()
    ? `, focus on ${params.customFocus.trim()}`
    : "";
  const focusSuffixZh = params.customFocus?.trim()
    ? `，重点突出${params.customFocus.trim()}`
    : "";

  if (params.style === "concise" || params.detailLevel === "concise") {
    const tagsEn = params.odLabelsEn.slice(0, 4).join(", ");
    const tagsZh = params.odLabelsZh.slice(0, 4).join("，");
    return {
      promptEn: [cleanCaptionToPrompt(params.shortEn), tagsEn, `${colorHintEn} palette`]
        .filter(Boolean)
        .join(", ") + focusSuffixEn,
      promptZh: [cleanCaptionToPrompt(params.shortZh), tagsZh, `${colorHintZh}色调`]
        .filter(Boolean)
        .join("，") + focusSuffixZh,
    };
  }

  if (params.style === "midjourney") {
    const clausesEn = baseEn
      .split(/\.\s+/)
      .map((s) => s.replace(/\.$/, "").trim())
      .filter(Boolean);
    const clausesZh = baseZh
      .split(/[。；]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      promptEn: `${clausesEn.join(", ")}, ${colorHintEn} color harmony, cinematic lighting, rich visual detail${focusSuffixEn}`,
      promptZh: `${clausesZh.join("，")}，${colorHintZh}色彩层次，电影感布光，精细画面细节${focusSuffixZh}`,
    };
  }

  if (params.style === "stable_diffusion") {
    return {
      promptEn: `masterpiece, high detail, ${baseEn}, ${colorHintEn} color palette, balanced composition, sharp focus${focusSuffixEn}`,
      promptZh: `高画质杰作，极致细节，${baseZh}，${colorHintZh}配色，均衡构图，锐利焦段${focusSuffixZh}`,
    };
  }

  // universal
  const masterExtraEn =
    params.detailLevel === "master"
      ? `, featuring ${colorHintEn} tones, crisp textures, atmospheric lighting, and natural depth of field`
      : `, ${colorHintEn} color palette, clear lighting and composition`;
  const masterExtraZh =
    params.detailLevel === "master"
      ? `，整体呈现${colorHintZh}色彩搭配，质感细腻，光影层次分明，具备自然景深感`
      : `，融合${colorHintZh}色调，光影与构图清晰`;

  return {
    promptEn: `${baseEn.replace(/\.$/, "")}${masterExtraEn}${focusSuffixEn}.`,
    promptZh: `${baseZh.replace(/[。.]$/, "")}${masterExtraZh}${focusSuffixZh}。`,
  };
}

export async function analyzeImageLocally(params: {
  base64: string;
  mimeType: string;
  style: PromptStyle;
  detailLevel: DetailLevel;
  aspectRatio: string;
  customFocus?: string;
}): Promise<PromptAnalysisResult> {
  const bytes = Buffer.from(params.base64, "base64");
  const blob = new Blob([bytes], { type: params.mimeType });
  const rawImage = await RawImage.fromBlob(blob);

  const [bundle, palette] = await Promise.all([
    getFlorence(),
    extractPaletteFromRawImage(rawImage),
  ]);

  const detailedRaw = await runFlorenceTask(
    bundle,
    rawImage,
    "<MORE_DETAILED_CAPTION>",
    180
  );
  const shortRaw = await runFlorenceTask(bundle, rawImage, "<CAPTION>", 70);
  const odRaw = (await runFlorenceTask(bundle, rawImage, "<OD>", 90)) as
    | { labels?: string[] }
    | undefined;

  const detailedEn =
    typeof detailedRaw === "string" && detailedRaw.trim()
      ? detailedRaw.trim()
      : typeof shortRaw === "string"
        ? shortRaw.trim()
        : "Detailed visual scene";
  const shortEn =
    typeof shortRaw === "string" && shortRaw.trim()
      ? cleanCaptionToPrompt(shortRaw)
      : cleanCaptionToPrompt(detailedEn).split(".")[0] || detailedEn;

  const uniqueOdEn = [
    ...new Set(
      (odRaw?.labels ?? [])
        .map((l) => l.trim().toLowerCase())
        .filter((l) => l.length > 1)
    ),
  ].slice(0, 6);

  const [detailedZh, shortZh, ...translatedTags] = await Promise.all([
    translateEnToZh(cleanCaptionToPrompt(detailedEn)),
    translateEnToZh(shortEn),
    ...uniqueOdEn.map((lbl) => translateLabelToZh(lbl)),
  ]);

  const { promptEn, promptZh } = buildStyleAdaptedPrompts({
    detailedEn,
    detailedZh,
    shortEn,
    shortZh,
    odLabelsEn: uniqueOdEn,
    odLabelsZh: translatedTags,
    palette,
    style: params.style,
    detailLevel: params.detailLevel,
    customFocus: params.customFocus,
  });

  const tags: PromptTag[] = uniqueOdEn.map((enLabel, idx) => ({
    category: "subject",
    en: enLabel,
    zh: translatedTags[idx] || enLabel,
  }));

  const seenColorTag = new Set<string>();
  const uniqueColorTags = palette
    .filter((c) => {
      if (seenColorTag.has(c.nameEn)) return false;
      seenColorTag.add(c.nameEn);
      return true;
    })
    .slice(0, 3);

  tags.push(
    ...uniqueColorTags.map((c) => ({
      category: "color" as const,
      en: c.nameEn.toLowerCase(),
      zh: c.nameZh,
    })),
    {
      category: "style",
      en: "detailed visual composition",
      zh: "精细视觉构图",
    },
    {
      category: "lighting",
      en: "natural balanced lighting",
      zh: "自然均衡光影",
    }
  );

  const shortWords = shortEn.split(/\s+/).slice(0, 6).join(" ");
  const titleEn = capitalizeFirst(shortWords || "Visual Scene");
  const titleZh = shortZh.replace(/[。，,.]/g, "").slice(0, 14) || "本地AI识图结果";

  const colorSummaryZh = palette.map((c) => c.nameZh).join("、");
  const colorSummaryEn = palette.map((c) => c.nameEn).join(", ");
  const subjectListZh = translatedTags.filter(Boolean).join("、") || titleZh;
  const subjectListEn = uniqueOdEn.join(", ") || shortEn;

  return {
    titleZh,
    titleEn,
    promptZh,
    promptEn,
    shortPromptZh: cleanCaptionToPrompt(shortZh),
    shortPromptEn: capitalizeFirst(shortEn),
    negativePromptZh: "低画质，模糊，噪点，变形失真，多余肢体，水印，文字遮挡",
    negativePromptEn:
      "low quality, blurry, noise, distorted anatomy, extra limbs, watermark, text overlay",
    midjourneyParams: `--ar ${params.aspectRatio} --v 6.1 --stylize 250`,
    breakdown: {
      subjectZh: `识别到核心元素：${subjectListZh}`,
      subjectEn: `Detected visual elements: ${subjectListEn}`,
      styleZh:
        params.style === "midjourney"
          ? "Midjourney 视觉词组结构"
          : params.style === "stable_diffusion"
            ? "Stable Diffusion / Flux 标签描述"
            : "通用自然视觉写实描述",
      styleEn:
        params.style === "midjourney"
          ? "Midjourney phrase-structured prompt"
          : params.style === "stable_diffusion"
            ? "Stable Diffusion / Flux token prompt"
            : "Natural-language descriptive visual style",
      compositionZh: `画幅比例 ${params.aspectRatio}，主体居中/层次结构清晰`,
      compositionEn: `Aspect ratio ${params.aspectRatio} with clear foreground-to-background framing`,
      lightingZh: "基于图像明暗与色调自动识别的均衡布光氛围",
      lightingEn: "Balanced scene illumination derived from tonal contrast",
      colorMoodZh: `提取主色板：${colorSummaryZh}`,
      colorMoodEn: `Extracted palette: ${colorSummaryEn}`,
    },
    tags: tags.slice(0, 12),
    palette,
    aspectRatio: params.aspectRatio,
    providerUsed: "Local Free AI (免 Key)",
    modelUsed: "Florence-2-base + Opus-MT",
    isDemo: false,
    analyzedAt: new Date().toISOString(),
  };
}

export async function refinePromptsLocally(
  body: RefineRequestBody
): Promise<{ promptZh: string; promptEn: string }> {
  if (body.direction === "sync_en_to_zh") {
    const promptZh = await translateEnToZh(body.promptEn);
    return { promptEn: body.promptEn, promptZh };
  }
  if (body.direction === "sync_zh_to_en") {
    const promptEn = await translateZhToEn(body.promptZh);
    return { promptEn, promptZh: body.promptZh };
  }

  const instr = body.instruction.trim();
  if (!instr) {
    return {
      promptEn: `${body.promptEn.replace(/\.$/, "")}, sharp focus, rich textures, atmospheric lighting.`,
      promptZh: `${body.promptZh.replace(/[。.]$/, "")}，焦段锐利，质感细腻，光影氛围饱满。`,
    };
  }

  const hasChinese = /[\u4e00-\u9fa5]/.test(instr);
  const cleanInstr = instr.replace(/^\+\s*/, "");
  const [instrEn, instrZh] = hasChinese
    ? [await translateZhToEn(cleanInstr), cleanInstr]
    : [cleanInstr, await translateEnToZh(cleanInstr)];

  return {
    promptEn: `${body.promptEn.replace(/\.$/, "")}, ${instrEn}.`,
    promptZh: `${body.promptZh.replace(/[。.]$/, "")}，${instrZh}。`,
  };
}
