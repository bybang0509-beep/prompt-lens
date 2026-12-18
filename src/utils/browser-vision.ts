import type {
  ColorSwatch,
  DetailLevel,
  PromptAnalysisResult,
  PromptStyle,
  RefineRequestBody,
} from "../../shared/types.js";
import {
  VISUAL_LABEL_ZH_MAP,
  buildLocalAnalysisResult,
  cleanCaptionToPrompt,
  extractPaletteFromPixels,
  polishChineseText,
} from "../../shared/vision-helpers.js";

const FLORENCE_MODEL_ID = "onnx-community/Florence-2-base";
const EN_ZH_MODEL_ID = "Xenova/opus-mt-en-zh";
const ZH_EN_MODEL_ID = "Xenova/opus-mt-zh-en";
const TRANSFORMERS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm";

type TransformersModule = typeof import("@huggingface/transformers");

async function loadTransformers(): Promise<TransformersModule> {
  return (await import(
    /* @vite-ignore */ TRANSFORMERS_CDN_URL
  )) as TransformersModule;
}
type FlorenceProcessor = Awaited<
  ReturnType<TransformersModule["AutoProcessor"]["from_pretrained"]>
> & {
  construct_prompts(task: string): string | string[];
  batch_decode(
    sequences: unknown,
    options?: { skip_special_tokens?: boolean }
  ): string[];
  post_process_generation(
    text: string,
    task: string,
    size: [number, number]
  ): Record<string, unknown>;
};

type FlorenceBundle = {
  model: Awaited<
    ReturnType<
      TransformersModule["Florence2ForConditionalGeneration"]["from_pretrained"]
    >
  >;
  processor: FlorenceProcessor;
  RawImage: TransformersModule["RawImage"];
};

let florencePromise: Promise<FlorenceBundle> | null = null;
let enZhPromise: Promise<(text: string) => Promise<unknown>> | null = null;
let zhEnPromise: Promise<(text: string) => Promise<unknown>> | null = null;
let chosenHost: string | null = null;

async function detectDeviceAndFp16(): Promise<{
  device: "webgpu" | "wasm";
  supportsFp16: boolean;
}> {
  try {
    const nav = navigator as Navigator & {
      gpu?: {
        requestAdapter: () => Promise<{
          features?: { has: (feat: string) => boolean };
        } | null>;
      };
    };
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        const supportsFp16 = Boolean(adapter.features?.has("shader-f16"));
        if (supportsFp16) {
          return { device: "webgpu", supportsFp16: true };
        }
      }
    }
  } catch {
    // fallback to wasm
  }
  return { device: "wasm", supportsFp16: false };
}

async function resolveRemoteHost(
  env: TransformersModule["env"]
): Promise<string> {
  if (chosenHost) {
    env.remoteHost = chosenHost;
    return chosenHost;
  }
  const candidates = ["https://huggingface.co/", "https://hf-mirror.com/"];

  for (const host of candidates) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `${host}onnx-community/Florence-2-base/resolve/main/config.json`,
        { method: "GET", signal: controller.signal }
      );
      window.clearTimeout(timer);
      if (res.ok) {
        chosenHost = host;
        env.remoteHost = host;
        return host;
      }
    } catch {
      // try next mirror
    }
  }

  chosenHost = candidates[0];
  env.remoteHost = chosenHost;
  return chosenHost;
}

async function getBrowserFlorence(
  onProgress?: (status: string) => void
): Promise<FlorenceBundle> {
  if (!florencePromise) {
    florencePromise = (async () => {
      try {
        onProgress?.("正在初始化浏览器免费 AI 运行环境...");
        const tf = await loadTransformers();
        tf.env.allowLocalModels = false;
        await resolveRemoteHost(tf.env);
        const { device, supportsFp16 } = await detectDeviceAndFp16();

        let lastPct = -1;
        const progress_callback = (info: {
          status?: string;
          progress?: number;
          file?: string;
        }) => {
          if (info.status === "progress" && typeof info.progress === "number") {
            const pct = Math.round(info.progress);
            if (pct !== lastPct && pct % 5 === 0) {
              lastPct = pct;
              onProgress?.(`正在下载免费视觉模型 (${pct}%)...`);
            }
          }
        };

        const loadWith = async (targetDevice: "webgpu" | "wasm", useFp16: boolean) =>
          Promise.all([
            tf.Florence2ForConditionalGeneration.from_pretrained(
              FLORENCE_MODEL_ID,
              {
                device: targetDevice,
                dtype: useFp16
                  ? {
                      embed_tokens: "fp16",
                      vision_encoder: "fp16",
                      encoder_model: "q4",
                      decoder_model_merged: "q4",
                    }
                  : {
                      embed_tokens: "q8",
                      vision_encoder: "q8",
                      encoder_model: "q4",
                      decoder_model_merged: "q4",
                    },
                progress_callback,
              }
            ),
            tf.AutoProcessor.from_pretrained(FLORENCE_MODEL_ID) as Promise<
              FlorenceProcessor
            >,
          ]);

        let model: FlorenceBundle["model"];
        let processor: FlorenceBundle["processor"];
        try {
          [model, processor] = await loadWith(device, supportsFp16);
        } catch (err) {
          if (device === "webgpu") {
            [model, processor] = await loadWith("wasm", false);
          } else {
            throw err;
          }
        }

        return { model, processor, RawImage: tf.RawImage };
      } catch (err) {
        florencePromise = null;
        throw err;
      }
    })();
  }
  return florencePromise;
}

async function getBrowserEnZhTranslator(
  onProgress?: (status: string) => void
): Promise<(text: string) => Promise<unknown>> {
  if (!enZhPromise) {
    enZhPromise = (async () => {
      try {
        onProgress?.("正在加载本地中英翻译模型...");
        const tf = await loadTransformers();
        tf.env.allowLocalModels = false;
        await resolveRemoteHost(tf.env);
        const pipe = await tf.pipeline("translation", EN_ZH_MODEL_ID, {
          dtype: "q8",
          device: "wasm",
        });
        return pipe as unknown as (text: string) => Promise<unknown>;
      } catch (err) {
        enZhPromise = null;
        throw err;
      }
    })();
  }
  return enZhPromise;
}

async function getBrowserZhEnTranslator(): Promise<
  (text: string) => Promise<unknown>
> {
  if (!zhEnPromise) {
    zhEnPromise = (async () => {
      try {
        const tf = await loadTransformers();
        tf.env.allowLocalModels = false;
        await resolveRemoteHost(tf.env);
        const pipe = await tf.pipeline("translation", ZH_EN_MODEL_ID, {
          dtype: "q8",
          device: "wasm",
        });
        return pipe as unknown as (text: string) => Promise<unknown>;
      } catch (err) {
        zhEnPromise = null;
        throw err;
      }
    })();
  }
  return zhEnPromise;
}

async function translateEnToZhBrowser(
  text: string,
  onProgress?: (status: string) => void
): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  const translator = await getBrowserEnZhTranslator(onProgress);
  const out = (await translator(clean)) as Array<{
    translation_text?: string;
  }>;
  return polishChineseText(out?.[0]?.translation_text || clean);
}

async function translateLabelBrowser(
  enLabel: string,
  onProgress?: (status: string) => void
): Promise<string> {
  const lower = enLabel.trim().toLowerCase();
  if (VISUAL_LABEL_ZH_MAP[lower]) {
    return VISUAL_LABEL_ZH_MAP[lower];
  }
  const translated = await translateEnToZhBrowser(
    `There is a ${lower}.`,
    onProgress
  );
  const cleaned = polishChineseText(translated)
    .replace(
      /^(这里有一个|这里有一只|这里有一座|这里有|这是一个|有一个|一只|一座)/u,
      ""
    )
    .replace(/[。，,.]/g, "")
    .trim();
  if (!cleaned || /(.{1,4})\1{2,}/.test(cleaned)) {
    return enLabel;
  }
  return cleaned;
}

function extractPaletteInBrowser(dataUrl: string): Promise<ColorSwatch[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 40;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve([
          { hex: "#1F2937", nameZh: "深石板灰", nameEn: "Deep Slate" },
          { hex: "#6366F1", nameZh: "靛紫罗兰", nameEn: "Indigo Violet" },
          { hex: "#E5E7EB", nameZh: "暖米象牙", nameEn: "Warm Ivory" },
        ]);
        return;
      }
      ctx.drawImage(img, 0, 0, 40, 40);
      const imageData = ctx.getImageData(0, 0, 40, 40);
      resolve(extractPaletteFromPixels(imageData.data, 4));
    };
    img.onerror = () =>
      resolve([
        { hex: "#1F2937", nameZh: "深石板灰", nameEn: "Deep Slate" },
        { hex: "#6366F1", nameZh: "靛紫罗兰", nameEn: "Indigo Violet" },
        { hex: "#E5E7EB", nameZh: "暖米象牙", nameEn: "Warm Ivory" },
      ]);
    img.src = dataUrl;
  });
}

async function runBrowserFlorenceTask(
  bundle: FlorenceBundle,
  image: unknown,
  task: "<CAPTION>" | "<MORE_DETAILED_CAPTION>" | "<OD>",
  maxTokens: number
): Promise<unknown> {
  const prompts = bundle.processor.construct_prompts(task);
  const inputs = await bundle.processor(image as never, prompts as never);
  const genIds = await bundle.model.generate({
    ...inputs,
    max_new_tokens: maxTokens,
  });
  const decoded = bundle.processor.batch_decode(genIds, {
    skip_special_tokens: false,
  })[0];
  const rawImg = image as { size: [number, number] };
  const parsed = bundle.processor.post_process_generation(
    decoded,
    task,
    rawImg.size
  );
  return parsed?.[task];
}

export async function analyzeImageInBrowser(params: {
  dataUrl: string;
  style: PromptStyle;
  detailLevel: DetailLevel;
  aspectRatio: string;
  customFocus?: string;
  onProgress?: (status: string) => void;
}): Promise<PromptAnalysisResult> {
  const [bundle, palette] = await Promise.all([
    getBrowserFlorence(params.onProgress),
    extractPaletteInBrowser(params.dataUrl),
  ]);

  params.onProgress?.("正在识别画面细节并生成双语提示词...");
  const rawImage = await bundle.RawImage.read(params.dataUrl);

  const detailedRaw = await runBrowserFlorenceTask(
    bundle,
    rawImage,
    "<MORE_DETAILED_CAPTION>",
    180
  );
  const shortRaw = await runBrowserFlorenceTask(
    bundle,
    rawImage,
    "<CAPTION>",
    70
  );
  const odRaw = (await runBrowserFlorenceTask(bundle, rawImage, "<OD>", 90)) as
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
    translateEnToZhBrowser(cleanCaptionToPrompt(detailedEn), params.onProgress),
    translateEnToZhBrowser(shortEn, params.onProgress),
    ...uniqueOdEn.map((lbl) => translateLabelBrowser(lbl, params.onProgress)),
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
    providerUsed: "Browser Free AI (WebGPU/WASM)",
    modelUsed: "Florence-2-base + Opus-MT",
  });
}

export async function refinePromptsInBrowser(
  body: RefineRequestBody
): Promise<{ promptZh: string; promptEn: string }> {
  if (body.direction === "sync_en_to_zh") {
    const promptZh = await translateEnToZhBrowser(body.promptEn);
    return { promptEn: body.promptEn, promptZh };
  }
  if (body.direction === "sync_zh_to_en") {
    const translator = await getBrowserZhEnTranslator();
    const out = (await translator(body.promptZh.trim())) as Array<{
      translation_text?: string;
    }>;
    return {
      promptEn: (out?.[0]?.translation_text || body.promptEn).trim(),
      promptZh: body.promptZh,
    };
  }

  const instr = body.instruction.trim();
  if (!instr) {
    return {
      promptEn: `${body.promptEn.replace(/\.$/, "")}, sharp focus, rich textures, atmospheric lighting.`,
      promptZh: `${body.promptZh.replace(/[。.]$/, "")}，焦段锐利，质感细腻，光影氛围饱满。`,
    };
  }

  const cleanInstr = instr.replace(/^\+\s*/, "");
  const hasChinese = /[\u4e00-\u9fa5]/.test(cleanInstr);
  if (hasChinese) {
    const translator = await getBrowserZhEnTranslator();
    const out = (await translator(cleanInstr)) as Array<{
      translation_text?: string;
    }>;
    const instrEn = (out?.[0]?.translation_text || cleanInstr).trim();
    return {
      promptEn: `${body.promptEn.replace(/\.$/, "")}, ${instrEn}.`,
      promptZh: `${body.promptZh.replace(/[。.]$/, "")}，${cleanInstr}。`,
    };
  }

  const instrZh = await translateEnToZhBrowser(cleanInstr);
  return {
    promptEn: `${body.promptEn.replace(/\.$/, "")}, ${cleanInstr}.`,
    promptZh: `${body.promptZh.replace(/[。.]$/, "")}，${instrZh}。`,
  };
}
