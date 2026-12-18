import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AIAnalysisPayloadSchema } from "../shared/types.js";
import { normalizeAndValidateAnalysis } from "../server/ai-service.js";
import {
  ANALYSIS_JSON_SCHEMA,
  buildAnalyzeUserPrompt,
  buildRefineUserPrompt,
} from "../server/prompts.js";
import { resolveEffectiveProxy } from "../server/proxy.js";
import {
  fetchPublicImageAsBase64,
  normalizeBase64Image,
} from "../server/url-fetcher.js";

describe("PromptLens server core logic", () => {
  it("normalizes base64 data URLs and validates supported mime types", () => {
    const sample = Buffer.from("fake-png-bytes").toString("base64");
    const out = normalizeBase64Image({
      imageBase64: `data:image/jpg;base64,${sample}`,
    });
    assert.equal(out.mimeType, "image/jpeg");
    assert.equal(out.base64, sample);

    assert.throws(() => {
      normalizeBase64Image({
        imageBase64: sample,
        mimeType: "image/svg+xml",
      });
    }, /Unsupported image format/);
  });

  it("blocks private/localhost URLs to prevent SSRF", async () => {
    await assert.rejects(
      () => fetchPublicImageAsBase64("http://127.0.0.1:8080/secret.png"),
      /Blocked/
    );
    await assert.rejects(
      () => fetchPublicImageAsBase64("http://localhost:3000/test.png"),
      /Blocked/
    );
    await assert.rejects(
      () => fetchPublicImageAsBase64("http://169.254.169.254/latest/meta-data/"),
      /Blocked/
    );
    await assert.rejects(
      () => fetchPublicImageAsBase64("file:///etc/passwd"),
      /Only http and https/
    );
  });

  it("builds bilingual style-aware prompts and exposes valid schema", () => {
    const prompt = buildAnalyzeUserPrompt({
      style: "midjourney",
      detailLevel: "master",
      aspectRatio: "16:9",
      customFocus: "强调电影感冷暖光影",
    });
    assert.match(prompt, /Midjourney/i);
    assert.match(prompt, /16:9/);
    assert.match(prompt, /强调电影感冷暖光影/);

    const refine = buildRefineUserPrompt({
      promptZh: "测试中文提示词",
      promptEn: "Test English prompt",
      instruction: "加上体积光",
      direction: "enhance",
      style: "universal",
    });
    assert.match(refine, /测试中文提示词/);
    assert.match(refine, /加上体积光/);
    assert.ok(ANALYSIS_JSON_SCHEMA.required.includes("promptZh"));
    assert.ok(ANALYSIS_JSON_SCHEMA.required.includes("promptEn"));
  });

  it("validates structured bilingual AI output schema", () => {
    const parsed = AIAnalysisPayloadSchema.parse({
      titleZh: "山巅日出",
      titleEn: "Mountain Sunrise",
      promptZh: "金色晨光下的雪山之巅，柔和云海，摄影级清晰度。",
      promptEn: "Snowy mountain summit under golden sunrise light, soft sea of clouds, crisp editorial photo.",
      shortPromptZh: "晨曦中的云海雪峰。",
      shortPromptEn: "Snowy peaks above glowing dawn clouds.",
      negativePromptZh: "模糊，水印，低画质",
      negativePromptEn: "blurry, watermark, low quality",
      midjourneyParams: "--ar 16:9 --v 6.1",
      breakdown: {
        subjectZh: "雪山山峰与云海",
        subjectEn: "Snowy summit and cloud sea",
        styleZh: "风光摄影",
        styleEn: "Landscape photography",
        compositionZh: "广角远景",
        compositionEn: "Wide landscape shot",
        lightingZh: "日出暖光",
        lightingEn: "Warm sunrise light",
        colorMoodZh: "金橙与冷蓝对比，壮阔宁静",
        colorMoodEn: "Warm gold against cool slate blue, serene grandeur",
      },
      tags: [
        { category: "subject", zh: "雪山云海", en: "snowy mountain clouds" },
        { category: "lighting", zh: "破晓金光", en: "golden sunrise light" },
        { category: "style", zh: "风光摄影", en: "landscape photography" },
      ],
      palette: [
        { hex: "#F5B971", nameZh: "日出金", nameEn: "Sunrise Gold" },
        { hex: "#2A3D52", nameZh: "深山蓝", nameEn: "Mountain Slate" },
        { hex: "#EAE2D6", nameZh: "晨雾白", nameEn: "Mist Ivory" },
      ],
    });
    assert.equal(parsed.tags.length, 3);
    assert.equal(parsed.palette.length, 3);
  });

  it("parses manual proxy overrides cleanly", () => {
    assert.equal(
      resolveEffectiveProxy("127.0.0.1:7890"),
      "http://127.0.0.1:7890"
    );
    assert.equal(
      resolveEffectiveProxy("http=127.0.0.1:7890;https=127.0.0.1:14602"),
      "http://127.0.0.1:14602"
    );
    assert.equal(resolveEffectiveProxy("socks5://127.0.0.1:1080"), null);
  });

  it("normalizes partial outputs from smaller free vision models", () => {
    const normalized = normalizeAndValidateAnalysis(
      {
        promptZh: "夕阳下的海边灯塔，暖橙色调",
        promptEn: "Coastal lighthouse at sunset, warm orange tones",
        tags: [{ category: "LIGHTING", zh: "夕阳暖光", en: "sunset glow" }],
      },
      "16:9"
    );
    assert.equal(normalized.tags.length, 3);
    assert.equal(normalized.tags[0].category, "lighting");
    assert.equal(normalized.palette.length, 3);
    assert.match(normalized.midjourneyParams, /--ar 16:9/);
  });
});
