import type { PromptAnalysisResult } from "../../shared/types.js";

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function formatBilingualPrompt(en: string, zh: string): string {
  return `[English Prompt]\n${en.trim()}\n\n[中文提示词]\n${zh.trim()}`;
}

export function formatMidjourneyPrompt(en: string, params: string): string {
  const cleanPrompt = en.trim();
  const cleanParams = params.trim();
  if (!cleanParams) return cleanPrompt;
  if (cleanPrompt.includes("--ar ") || cleanPrompt.includes("--v ")) {
    return cleanPrompt;
  }
  return `${cleanPrompt} ${cleanParams}`;
}

export function formatMarkdownReport(
  result: PromptAnalysisResult,
  enPrompt: string,
  zhPrompt: string
): string {
  const tagsEn = result.tags.map((t) => `\`${t.en}\``).join(", ");
  const tagsZh = result.tags.map((t) => `\`${t.zh}\``).join("、");
  const colors = result.palette
    .map((c) => `- ${c.hex} (${c.nameZh} / ${c.nameEn})`)
    .join("\n");

  return `# ${result.titleZh} | ${result.titleEn}

## English Prompt
\`\`\`text
${enPrompt.trim()}
\`\`\`

## 中文提示词
\`\`\`text
${zhPrompt.trim()}
\`\`\`

## Midjourney Command
\`\`\`text
${formatMidjourneyPrompt(enPrompt, result.midjourneyParams)}
\`\`\`

## Negative Prompt
- **EN:** ${result.negativePromptEn}
- **ZH:** ${result.negativePromptZh}

## Visual Breakdown
- **Subject / 主体:** ${result.breakdown.subjectEn} / ${result.breakdown.subjectZh}
- **Style / 风格:** ${result.breakdown.styleEn} / ${result.breakdown.styleZh}
- **Composition / 构图:** ${result.breakdown.compositionEn} / ${result.breakdown.compositionZh}
- **Lighting / 光影:** ${result.breakdown.lightingEn} / ${result.breakdown.lightingZh}
- **Color & Mood / 色彩氛围:** ${result.breakdown.colorMoodEn} / ${result.breakdown.colorMoodZh}

## Modular Tags
- **EN:** ${tagsEn}
- **ZH:** ${tagsZh}

## Color Palette
${colors}
`;
}
