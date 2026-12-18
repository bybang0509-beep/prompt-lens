import {
  Expand,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  DETAIL_LEVELS,
  PROMPT_STYLES,
  type DetailLevel,
  type PromptStyle,
} from "../../shared/types.js";
import { UI_TEXT, type UILang } from "../i18n/ui.js";
import type { ProcessedImage } from "../utils/image.js";

interface ImageStageProps {
  lang: UILang;
  image: ProcessedImage | null;
  style: PromptStyle;
  detailLevel: DetailLevel;
  customFocus: string;
  isAnalyzing: boolean;
  isLoadingUrl: boolean;
  onStyleChange: (style: PromptStyle) => void;
  onDetailChange: (detail: DetailLevel) => void;
  onCustomFocusChange: (focus: string) => void;
  onSelectFile: (file: File) => void;
  onLoadUrl: (url: string) => void;
  onClearImage: () => void;
  onAnalyze: () => void;
}

export function ImageStage({
  lang,
  image,
  style,
  detailLevel,
  customFocus,
  isAnalyzing,
  isLoadingUrl,
  onStyleChange,
  onDetailChange,
  onCustomFocusChange,
  onSelectFile,
  onLoadUrl,
  onClearImage,
  onAnalyze,
}: ImageStageProps) {
  const t = UI_TEXT[lang];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [zoomOpen, setZoomOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isAnalyzing) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => +(s + 0.1).toFixed(1));
    }, 100);
    return () => window.clearInterval(timer);
  }, [isAnalyzing]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name))) {
      onSelectFile(file);
      return;
    }
    const uriList = e.dataTransfer.getData("text/uri-list")?.trim();
    const plain = e.dataTransfer.getData("text/plain")?.trim();
    const candidateUrl = uriList || plain;
    if (candidateUrl && /^https?:\/\//i.test(candidateUrl)) {
      const firstUrl = candidateUrl.split(/\r?\n/)[0]?.trim();
      if (firstUrl) onLoadUrl(firstUrl);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onLoadUrl(urlInput.trim());
  };

  return (
    <div className="space-y-4">
      {/* Image Dropzone / Preview Card */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#131620] shadow-xl">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelectFile(file);
            e.target.value = "";
          }}
        />

        {!image ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`studio-grid-bg flex min-h-[270px] cursor-pointer flex-col items-center justify-center p-6 text-center transition ${
              isDragging
                ? "border-2 border-dashed border-indigo-400 bg-indigo-500/10"
                : "hover:bg-white/[0.02]"
            }`}
          >
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-300 shadow-inner">
              <ImagePlus className="h-7 w-7" />
            </div>
            <p className="max-w-xs text-sm font-medium text-zinc-100">
              {t.dropTitle}
            </p>
            <p className="mt-1.5 max-w-xs text-xs text-zinc-400">{t.dropSub}</p>
            <span className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/8 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/14">
              <Upload className="h-3.5 w-3.5" />
              {t.selectFile}
            </span>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className="relative"
          >
            <div className="studio-checkerboard relative flex max-h-[360px] min-h-[240px] items-center justify-center overflow-hidden p-3">
              <img
                src={image.dataUrl}
                alt={image.fileName || "Uploaded visual"}
                className="max-h-[336px] w-auto rounded-lg object-contain shadow-2xl"
              />
              {isDragging && (
                <div className="absolute inset-0 flex items-center justify-center bg-indigo-950/80 backdrop-blur-xs">
                  <p className="rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-4 py-2 text-sm font-medium text-white">
                    {t.replaceImage}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#0E1119] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-200">
                  {image.aspectRatio}
                </span>
                <span className="font-mono text-[11px]">
                  {image.width}×{image.height}
                </span>
                {image.fileName && (
                  <span className="hidden max-w-[140px] truncate text-zinc-500 sm:inline">
                    {image.fileName}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10"
                >
                  <Expand className="h-3 w-3" />
                  {t.zoomImage}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10"
                >
                  <RefreshCw className="h-3 w-3" />
                  {t.replaceImage}
                </button>
                <button
                  type="button"
                  onClick={onClearImage}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  {t.clearImage}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* URL Input Bar */}
        <form
          onSubmit={handleUrlSubmit}
          className="flex items-center gap-2 border-t border-white/8 bg-[#0E1119]/70 px-3 py-2.5"
        >
          <Link2 className="h-4 w-4 shrink-0 text-zinc-500" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t.urlPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-xs text-zinc-200 placeholder-zinc-500 outline-none"
          />
          <button
            type="submit"
            disabled={isLoadingUrl || !urlInput.trim()}
            className="shrink-0 rounded-lg border border-white/10 bg-white/8 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/14 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isLoadingUrl ? t.loadingUrl : t.loadUrl}
          </button>
        </form>
      </div>

      {/* Recognition Controls Card */}
      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#131620] p-4 shadow-xl">
        {/* Style selector */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
            <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
            <span>{t.styleLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PROMPT_STYLES.map((item) => {
              const info = t.styles[item];
              const active = style === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => onStyleChange(item)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-indigo-500/60 bg-indigo-500/15 shadow-sm shadow-indigo-500/10"
                      : "border-white/8 bg-[#0B0D12]/60 hover:border-white/15 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="text-xs font-semibold text-zinc-100">
                    {info.name}
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                    {info.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detail level + optional focus */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
              <span>{t.detailLabel}</span>
            </div>
            <div className="grid grid-cols-3 rounded-xl border border-white/8 bg-[#0B0D12] p-1">
              {DETAIL_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onDetailChange(lvl)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    detailLevel === lvl
                      ? "bg-indigo-600 text-white shadow"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.details[lvl]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              {t.customFocusLabel}
            </label>
            <input
              type="text"
              value={customFocus}
              onChange={(e) => onCustomFocusChange(e.target.value)}
              placeholder={t.customFocusPlaceholder}
              className="w-full rounded-xl border border-white/8 bg-[#0B0D12] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Primary Analyze CTA */}
        <button
          type="button"
          disabled={!image || isAnalyzing}
          onClick={onAnalyze}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>
                {t.analyzingBtn} ({elapsedSec.toFixed(1)}s)
              </span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>{t.analyzeBtn}</span>
            </>
          )}
        </button>
      </div>

      {/* Zoom Lightbox */}
      {zoomOpen && image && (
        <div
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            className="absolute top-5 right-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={image.dataUrl}
            alt="Zoom preview"
            className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
