import type {
  ColorSwatch,
  DetailLevel,
  PromptAnalysisResult,
  PromptStyle,
  PromptTag,
} from "./types.js";

export const VISUAL_LABEL_ZH_MAP: Record<string, string> = {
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

export function extractPaletteFromPixels(
  data: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4 = 3
): ColorSwatch[] {
  const buckets = new Map<
    string,
    { rSum: number; gSum: number; bSum: number; count: number }
  >();

  for (let i = 0; i < data.length; i += channels) {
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

export function polishChineseText(text: string): string {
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

export function cleanCaptionToPrompt(caption: string): string {
  return caption
    .trim()
    .replace(
      /^(the image is an?\s+|the image shows\s+|this image shows\s+|in this image,?\s*|the picture shows\s+|a photo of\s+|an image of\s+|this picture depicts\s+|the scene depicts\s+)/i,
      ""
    )
    .replace(
      /^(画面展示了|这张图片展示了|图中显示|照片中展示了|画面中可以看到|图像是一张|图像是)\s*/u,
      ""
    )
    .trim();
}

export function capitalizeFirst(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function buildStyleAdaptedPrompts(params: {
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
      promptEn:
        [cleanCaptionToPrompt(params.shortEn), tagsEn, `${colorHintEn} palette`]
          .filter(Boolean)
          .join(", ") + focusSuffixEn,
      promptZh:
        [cleanCaptionToPrompt(params.shortZh), tagsZh, `${colorHintZh}色调`]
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

export function buildLocalAnalysisResult(params: {
  detailedEn: string;
  detailedZh: string;
  shortEn: string;
  shortZh: string;
  odLabelsEn: string[];
  odLabelsZh: string[];
  palette: ColorSwatch[];
  style: PromptStyle;
  detailLevel: DetailLevel;
  aspectRatio: string;
  customFocus?: string;
  providerUsed: string;
  modelUsed: string;
}): PromptAnalysisResult {
  const { promptEn, promptZh } = buildStyleAdaptedPrompts(params);

  const tags: PromptTag[] = params.odLabelsEn.map((enLabel, idx) => ({
    category: "subject",
    en: enLabel,
    zh: params.odLabelsZh[idx] || enLabel,
  }));

  const seenColorTag = new Set<string>();
  const uniqueColorTags = params.palette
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

  const shortWords = params.shortEn.split(/\s+/).slice(0, 6).join(" ");
  const titleEn = capitalizeFirst(shortWords || "Visual Scene");
  const titleZh =
    params.shortZh.replace(/[。，,.]/g, "").slice(0, 14) || "AI 识图结果";

  const colorSummaryZh = params.palette.map((c) => c.nameZh).join("、");
  const colorSummaryEn = params.palette.map((c) => c.nameEn).join(", ");
  const subjectListZh =
    params.odLabelsZh.filter(Boolean).join("、") || titleZh;
  const subjectListEn = params.odLabelsEn.join(", ") || params.shortEn;

  return {
    titleZh,
    titleEn,
    promptZh,
    promptEn,
    shortPromptZh: cleanCaptionToPrompt(params.shortZh),
    shortPromptEn: capitalizeFirst(params.shortEn),
    negativePromptZh:
      "低画质，模糊，噪点，变形失真，多余肢体，水印，文字遮挡",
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
    palette: params.palette,
    aspectRatio: params.aspectRatio,
    providerUsed: params.providerUsed,
    modelUsed: params.modelUsed,
    isDemo: false,
    analyzedAt: new Date().toISOString(),
  };
}
