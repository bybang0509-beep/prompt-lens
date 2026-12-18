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
  RefineRequestBody,
} from "../shared/types.js";
import {
  VISUAL_LABEL_ZH_MAP,
  buildLocalAnalysisResult,
  cleanCaptionToPrompt,
  extractPaletteFromPixels,
  polishChineseText,
} from "../shared/vision-helpers.js";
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

export async function extractPaletteFromRawImage(
  raw: RawImage
): Promise<ColorSwatch[]> {
  const thumb = await raw.rgb().resize(40, 40);
  return extractPaletteFromPixels(thumb.data, 3);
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

  return buildLocalAnalysisResult({
    detailedEn,
    detailedZh,
    shortEn,
    shortZh,
    odLabelsEn: uniqueOdEn,
    odLabelsZh: translatedTags,
    palette,
    style: params.style,
    detailLevel: params.detailLevel,
    aspectRatio: params.aspectRatio,
    customFocus: params.customFocus,
    providerUsed: "Local Free AI (免 Key)",
    modelUsed: "Florence-2-base + Opus-MT",
  });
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
