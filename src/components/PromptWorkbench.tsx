import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useState } from "react";
import type {
  PromptAnalysisResult,
  PromptStyle,
} from "../../shared/types.js";
import { UI_TEXT, type UILang } from "../i18n/ui.js";
import {
  formatBilingualPrompt,
  formatMarkdownReport,
  formatMidjourneyPrompt,
} from "../utils/clipboard.js";

type ViewMode = "both" | "zh" | "en";

interface PromptWorkbenchProps {
  lang: UILang;
  result: PromptAnalysisResult | null;
  analysisError: string | null;
  analysisProgress?: string | null;
  editableEn: string;
  editableZh: string;
  isAnalyzing: boolean;
  isRefining: boolean;
  style: PromptStyle;
  onChangeEn: (value: string) => void;
  onChangeZh: (value: string) => void;
  onCopy: (text: string, label?: string) => Promise<boolean>;
  onRefine: (
    direction: "enhance" | "sync_zh_to_en" | "sync_en_to_zh",
    instruction: string
  ) => void;
  onRetryAnalyze: () => void;
  onOpenSettings: () => void;
}

function CopyChipButton({
  text,
  label,
  copiedLabel,
  variant = "ghost",
  onCopy,
  icon: Icon = Copy,
}: {
  text: string;
  label: string;
  copiedLabel: string;
  variant?: "primary" | "secondary" | "ghost";
  onCopy: (text: string, label?: string) => Promise<boolean>;
  icon?: typeof Copy;
}) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    const ok = await onCopy(text, label);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const styleMap = {
    primary:
      "bg-indigo-600 text-white hover:bg-indigo-500 border border-indigo-400/30 shadow-md shadow-indigo-600/20",
    secondary:
      "bg-emerald-600/90 text-white hover:bg-emerald-500 border border-emerald-400/30 shadow-md shadow-emerald-600/15",
    ghost:
      "bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1] border border-white/10",
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
        copied
          ? "border border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
          : styleMap[variant]
      }`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-300" />
      ) : (
        <Icon className="h-3.5 w-3.5" />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

export function PromptWorkbench({
  lang,
  result,
  analysisError,
  analysisProgress,
  editableEn,
  editableZh,
  isAnalyzing,
  isRefining,
  onChangeEn,
  onChangeZh,
  onCopy,
  onRefine,
  onRetryAnalyze,
  onOpenSettings,
}: PromptWorkbenchProps) {
  const t = UI_TEXT[lang];
  const [viewMode, setViewMode] = useState<ViewMode>("both");
  const [refineInput, setRefineInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const flashCopied = async (id: string, text: string, label?: string) => {
    const ok = await onCopy(text, label);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    }
  };

  if (isAnalyzing) {
    return (
      <div className="flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#131620] p-8 text-center">
        <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/10">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
        </div>
        <h3 className="text-base font-semibold text-white">
          {analysisProgress || t.analyzingBtn}
        </h3>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
          {lang === "zh"
            ? "正在深度解析画面主体、镜头透视、光影层次、艺术风格与色彩构成，并生成地道的中英双语提示词..."
            : "Extracting subject details, camera optics, lighting, style, palette, and bilingual prompts..."}
        </p>
        <div className="mt-6 w-full max-w-md space-y-2.5">
          <div className="h-3 w-3/4 animate-pulse rounded-full bg-white/8" />
          <div className="h-3 w-full animate-pulse rounded-full bg-white/8" />
          <div className="h-3 w-5/6 animate-pulse rounded-full bg-white/8" />
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="space-y-4">
        {analysisError && (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-950/30 p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-rose-200">
                  {lang === "zh" ? "AI 识别图片失败" : "Image Recognition Failed"}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-rose-100/85">
                  {analysisError}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onRetryAnalyze}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-100 transition hover:bg-rose-500/30"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {lang === "zh" ? "重试识别" : "Retry"}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/15"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {lang === "zh" ? "检查 API 与代理设置" : "Check API & Proxy Settings"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="studio-grid-bg flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#131620]/60 p-8 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-indigo-300">
          <Sparkles className="h-7 w-7" />
        </div>
        <h3 className="text-lg font-semibold text-white">{t.emptyRightTitle}</h3>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
          {t.emptyRightDesc}
        </p>
        <div className="mt-6 grid max-w-lg grid-cols-1 gap-2.5 text-left sm:grid-cols-3">
          <div className="rounded-xl border border-white/8 bg-[#0B0D12]/80 p-3">
            <div className="text-xs font-semibold text-indigo-300">01 · Upload</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              {lang === "zh" ? "拖拽 / 截图 Ctrl+V / 链接" : "Drop, Ctrl+V paste, or URL"}
            </p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0B0D12]/80 p-3">
            <div className="text-xs font-semibold text-violet-300">02 · Decode</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              {lang === "zh" ? "中英双语 + 五维视觉拆解" : "Bilingual EN & CN + breakdown"}
            </p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0B0D12]/80 p-3">
            <div className="text-xs font-semibold text-emerald-300">03 · Copy</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              {lang === "zh" ? "一键复制使用或微调同步" : "One-click copy & live edit"}
            </p>
          </div>
        </div>
        </div>
      </div>
    );
  }

  const wordCountEn = editableEn.trim()
    ? editableEn.trim().split(/\s+/).length
    : 0;
  const charCountZh = editableZh.trim().length;

  const showEn = viewMode === "both" || viewMode === "en";
  const showZh = viewMode === "both" || viewMode === "zh";

  const breakdownItems = [
    {
      key: "subject",
      label: t.breakdownLabels.subject,
      zh: result.breakdown.subjectZh,
      en: result.breakdown.subjectEn,
    },
    {
      key: "style",
      label: t.breakdownLabels.style,
      zh: result.breakdown.styleZh,
      en: result.breakdown.styleEn,
    },
    {
      key: "composition",
      label: t.breakdownLabels.composition,
      zh: result.breakdown.compositionZh,
      en: result.breakdown.compositionEn,
    },
    {
      key: "lighting",
      label: t.breakdownLabels.lighting,
      zh: result.breakdown.lightingZh,
      en: result.breakdown.lightingEn,
    },
    {
      key: "colorMood",
      label: t.breakdownLabels.colorMood,
      zh: result.breakdown.colorMoodZh,
      en: result.breakdown.colorMoodEn,
    },
  ];

  return (
    <div className="space-y-4">
      {analysisError && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-950/30 p-4 shadow-xl">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs leading-relaxed text-rose-100">{analysisError}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onRetryAnalyze}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  <RefreshCw className="h-3 w-3" />
                  {lang === "zh" ? "重试识别" : "Retry"}
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/15"
                >
                  <KeyRound className="h-3 w-3" />
                  {lang === "zh" ? "API / 代理设置" : "API / Proxy Settings"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Header & Quick Copy Toolbar */}
      <div className="rounded-2xl border border-white/10 bg-[#131620] p-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  result.isDemo
                    ? "border border-amber-400/30 bg-amber-500/10 text-amber-300"
                    : "border border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                {result.isDemo ? t.sampleDemoTag : t.aiResultTag}
              </span>
              <span className="rounded-md bg-white/6 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                {result.modelUsed}
              </span>
              <span className="rounded-md bg-white/6 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                AR {result.aspectRatio}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">
              {lang === "zh"
                ? `${result.titleZh} · ${result.titleEn}`
                : `${result.titleEn} · ${result.titleZh}`}
            </h2>
          </div>

          {/* Language View Switcher */}
          <div className="flex items-center rounded-xl border border-white/10 bg-[#0B0D12] p-1">
            {(["both", "zh", "en"] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  viewMode === mode
                    ? "bg-indigo-600 text-white shadow"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.viewModes[mode]}
              </button>
            ))}
          </div>
        </div>

        {/* One-Click Copy Action Strip */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3.5">
          <CopyChipButton
            text={editableEn}
            label={t.copyEn}
            copiedLabel={t.copied}
            variant="primary"
            onCopy={onCopy}
          />
          <CopyChipButton
            text={editableZh}
            label={t.copyZh}
            copiedLabel={t.copied}
            variant="secondary"
            onCopy={onCopy}
          />
          <CopyChipButton
            text={formatBilingualPrompt(editableEn, editableZh)}
            label={t.copyBoth}
            copiedLabel={t.copied}
            variant="ghost"
            onCopy={onCopy}
          />
          <CopyChipButton
            text={formatMidjourneyPrompt(editableEn, result.midjourneyParams)}
            label={t.copyMj}
            copiedLabel={t.copied}
            variant="ghost"
            onCopy={onCopy}
          />
          <CopyChipButton
            text={formatMarkdownReport(result, editableEn, editableZh)}
            label={t.copyMarkdown}
            copiedLabel={t.copied}
            variant="ghost"
            icon={FileText}
            onCopy={onCopy}
          />
        </div>
      </div>

      {/* Main Editable Bilingual Prompts */}
      <div
        className={`grid gap-4 ${
          viewMode === "both" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {showEn && (
          <div className="flex flex-col rounded-2xl border border-indigo-500/25 bg-[#131620] p-4 shadow-lg">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
                <h3 className="text-xs font-semibold text-white">
                  {t.enPromptTitle}
                </h3>
                <span className="rounded-md bg-white/6 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {wordCountEn} {t.wordsCount}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRefining}
                  onClick={() => onRefine("sync_en_to_zh", "")}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10 disabled:opacity-50"
                  title={t.syncToZh}
                >
                  <ArrowLeftRight className="h-3 w-3 text-indigo-300" />
                  <span className="hidden sm:inline">{t.syncToZh}</span>
                </button>
                <CopyChipButton
                  text={editableEn}
                  label={t.copyEn}
                  copiedLabel={t.copied}
                  variant="primary"
                  onCopy={onCopy}
                />
              </div>
            </div>
            <textarea
              value={editableEn}
              onChange={(e) => onChangeEn(e.target.value)}
              rows={6}
              className="w-full flex-1 resize-y rounded-xl border border-white/8 bg-[#0B0D12] p-3.5 font-mono text-[13px] leading-relaxed text-zinc-100 outline-none focus:border-indigo-500"
            />
            <div className="mt-1.5 text-right text-[10px] text-zinc-500">
              {t.editableHint}
            </div>
          </div>
        )}

        {showZh && (
          <div className="flex flex-col rounded-2xl border border-emerald-500/25 bg-[#131620] p-4 shadow-lg">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <h3 className="text-xs font-semibold text-white">
                  {t.zhPromptTitle}
                </h3>
                <span className="rounded-md bg-white/6 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {charCountZh} {t.charsCount}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRefining}
                  onClick={() => onRefine("sync_zh_to_en", "")}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10 disabled:opacity-50"
                  title={t.syncToEn}
                >
                  <ArrowLeftRight className="h-3 w-3 text-emerald-300" />
                  <span className="hidden sm:inline">{t.syncToEn}</span>
                </button>
                <CopyChipButton
                  text={editableZh}
                  label={t.copyZh}
                  copiedLabel={t.copied}
                  variant="secondary"
                  onCopy={onCopy}
                />
              </div>
            </div>
            <textarea
              value={editableZh}
              onChange={(e) => onChangeZh(e.target.value)}
              rows={6}
              className="w-full flex-1 resize-y rounded-xl border border-white/8 bg-[#0B0D12] p-3.5 text-[13px] leading-relaxed text-zinc-100 outline-none focus:border-emerald-500"
            />
            <div className="mt-1.5 text-right text-[10px] text-zinc-500">
              {t.editableHint}
            </div>
          </div>
        )}
      </div>

      {/* AI Refine & Bilingual Polish Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#131620] p-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!refineInput.trim()) return;
            onRefine("enhance", refineInput.trim());
          }}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/8 bg-[#0B0D12] px-3 py-2">
            <Wand2 className="h-4 w-4 shrink-0 text-indigo-400" />
            <input
              type="text"
              value={refineInput}
              onChange={(e) => setRefineInput(e.target.value)}
              placeholder={t.refinePlaceholder}
              className="min-w-0 flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isRefining || !refineInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-medium text-white transition hover:bg-white/18 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isRefining ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
            )}
            <span>{isRefining ? t.refining : t.refineBtn}</span>
          </button>
        </form>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {t.refinePresets.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={isRefining}
              onClick={() => onRefine("enhance", preset)}
              className="rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-white disabled:opacity-45"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Short Prompt & Negative Prompt */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#131620] p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-200">
              {t.shortPromptTitle}
            </h3>
            <div className="flex gap-1.5">
              {showEn && (
                <button
                  type="button"
                  onClick={() =>
                    flashCopied("short-en", result.shortPromptEn, "EN")
                  }
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10"
                >
                  {copiedId === "short-en" ? "✓ EN" : "EN"}
                </button>
              )}
              {showZh && (
                <button
                  type="button"
                  onClick={() =>
                    flashCopied("short-zh", result.shortPromptZh, "中文")
                  }
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10"
                >
                  {copiedId === "short-zh" ? "✓ 中文" : "中文"}
                </button>
              )}
            </div>
          </div>
          {showEn && (
            <p className="font-mono text-xs leading-relaxed text-zinc-300">
              {result.shortPromptEn}
            </p>
          )}
          {showZh && (
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              {result.shortPromptZh}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131620] p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-200">
              {t.negativePromptTitle}
            </h3>
            <div className="flex gap-1.5">
              {showEn && (
                <button
                  type="button"
                  onClick={() =>
                    flashCopied("neg-en", result.negativePromptEn, "Negative EN")
                  }
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10"
                >
                  {copiedId === "neg-en" ? "✓ EN" : "EN"}
                </button>
              )}
              {showZh && (
                <button
                  type="button"
                  onClick={() =>
                    flashCopied("neg-zh", result.negativePromptZh, "反向中文")
                  }
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10"
                >
                  {copiedId === "neg-zh" ? "✓ 中文" : "中文"}
                </button>
              )}
            </div>
          </div>
          {showEn && (
            <p className="font-mono text-xs leading-relaxed text-rose-200/80">
              {result.negativePromptEn}
            </p>
          )}
          {showZh && (
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              {result.negativePromptZh}
            </p>
          )}
        </div>
      </div>

      {/* Midjourney Flags & Color Palette */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="rounded-2xl border border-white/10 bg-[#131620] p-4 md:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-200">
              {t.mjParamsTitle}
            </h3>
            <button
              type="button"
              onClick={() =>
                flashCopied("mj-flag", result.midjourneyParams, "MJ Params")
              }
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10"
            >
              {copiedId === "mj-flag" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedId === "mj-flag" ? t.copied : "Copy"}</span>
            </button>
          </div>
          <code className="block rounded-xl border border-white/8 bg-[#0B0D12] px-3 py-2 font-mono text-xs text-indigo-300">
            {result.midjourneyParams}
          </code>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131620] p-4 md:col-span-7">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <Palette className="h-3.5 w-3.5 text-pink-400" />
            <span>{t.paletteTitle}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {result.palette.map((swatch, idx) => {
              const cid = `pal-${idx}`;
              return (
                <button
                  key={`${swatch.hex}-${idx}`}
                  type="button"
                  onClick={() => flashCopied(cid, swatch.hex, swatch.hex)}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-left transition hover:border-white/25"
                >
                  <span
                    className="h-4 w-4 rounded-md border border-white/20 shadow-sm"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <div>
                    <div className="font-mono text-[11px] font-medium text-zinc-200">
                      {copiedId === cid ? "✓ Copied" : swatch.hex}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {lang === "zh" ? swatch.nameZh : swatch.nameEn}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5-Dimension Breakdown */}
      <div className="rounded-2xl border border-white/10 bg-[#131620] p-4">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
          <Layers className="h-3.5 w-3.5 text-indigo-400" />
          <span>{t.breakdownTitle}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {breakdownItems.map((item) => {
            const bid = `bd-${item.key}`;
            const copyVal =
              viewMode === "zh"
                ? item.zh
                : viewMode === "en"
                  ? item.en
                  : `${item.en}\n${item.zh}`;
            return (
              <div
                key={item.key}
                className="rounded-xl border border-white/8 bg-[#0B0D12]/80 p-3.5"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-indigo-300">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => flashCopied(bid, copyVal, item.label)}
                    className="rounded-md p-1 text-zinc-400 transition hover:bg-white/8 hover:text-zinc-200"
                    title="Copy"
                  >
                    {copiedId === bid ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                {showEn && (
                  <p className="font-mono text-[11px] leading-relaxed text-zinc-200">
                    {item.en}
                  </p>
                )}
                {showZh && (
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {item.zh}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
