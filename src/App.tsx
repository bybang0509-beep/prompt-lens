import { AlertCircle, CheckCircle2, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  DetailLevel,
  HealthResponse,
  PromptAnalysisResult,
  PromptStyle,
  ProviderConfig,
} from "../shared/types.js";
import { HistoryDrawer, type HistoryItem } from "./components/HistoryDrawer.js";
import { ImageStage } from "./components/ImageStage.js";
import { Navbar } from "./components/Navbar.js";
import { PromptWorkbench } from "./components/PromptWorkbench.js";
import { SettingsModal } from "./components/SettingsModal.js";
import { UI_TEXT, type UILang } from "./i18n/ui.js";
import {
  analyzeWithCloudInBrowser,
  refineWithCloudInBrowser,
} from "./utils/browser-cloud.js";
import {
  analyzeImageInBrowser,
  refinePromptsInBrowser,
} from "./utils/browser-vision.js";
import { copyToClipboard } from "./utils/clipboard.js";
import {
  processDataUrl,
  processImageBlob,
  type ProcessedImage,
} from "./utils/image.js";

const STORAGE_PROVIDER_KEY = "promptlens_provider_v1";
const STORAGE_HISTORY_KEY = "promptlens_history_v1";
const STORAGE_LANG_KEY = "promptlens_lang_v1";

interface ToastState {
  id: number;
  type: "success" | "error" | "info";
  message: string;
}

function loadSavedProvider(): ProviderConfig {
  try {
    const raw = localStorage.getItem(STORAGE_PROVIDER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProviderConfig;
      if (
        parsed &&
        (parsed.provider === "local" ||
          parsed.provider === "gemini" ||
          parsed.provider === "openai-compatible")
      ) {
        // If user previously had gemini selected with empty key, default seamlessly to free local mode
        if (parsed.provider === "gemini" && !parsed.apiKey?.trim()) {
          return { provider: "local" };
        }
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { provider: "local" };
}

function loadSavedHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function App() {
  const [lang, setLang] = useState<UILang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      return saved === "en" ? "en" : "zh";
    } catch {
      return "zh";
    }
  });

  const t = UI_TEXT[lang];

  const [health, setHealth] = useState<HealthResponse>({
    ok: true,
    hasServerGeminiKey: false,
    defaultGeminiModel: "gemini-4-hydrogen",
    supportedGeminiModels: [
      "gemini-4-hydrogen",
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ],
    detectedProxy: null,
    supportsServerLocalAI: false,
    localModelStatus: "idle",
    localModelCached: false,
  });

  const [providerConfig, setProviderConfig] = useState<ProviderConfig>(loadSavedProvider);
  const [history, setHistory] = useState<HistoryItem[]>(loadSavedHistory);

  const [image, setImage] = useState<ProcessedImage | null>(null);
  const [style, setStyle] = useState<PromptStyle>("universal");
  const [detailLevel, setDetailLevel] = useState<DetailLevel>("standard");
  const [customFocus, setCustomFocus] = useState("");

  const [result, setResult] = useState<PromptAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState<string | null>(null);
  const [hasBackendApi, setHasBackendApi] = useState<boolean>(false);
  const [editableEn, setEditableEn] = useState("");
  const [editableZh, setEditableZh] = useState("");

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoadingUrl, setIsLoadingUrl] = useState(false);
  const [isRefining, setIsRefining] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (type: ToastState["type"], message: string) => {
      const id = Date.now();
      setToast({ id, type, message });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 3200);
    },
    []
  );

  useEffect(() => {
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthResponse | null) => {
        if (data?.ok) {
          setHealth(data);
          setHasBackendApi(true);
        } else {
          setHasBackendApi(false);
          setHealth((prev) => ({ ...prev, supportsServerLocalAI: false }));
        }
      })
      .catch(() => {
        setHasBackendApi(false);
        setHealth((prev) => ({ ...prev, supportsServerLocalAI: false }));
      });
  }, []);

  const persistHistory = useCallback((next: HistoryItem[]) => {
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // If quota exceeded, trim older items
      try {
        localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(next.slice(0, 6)));
      } catch {
        // ignore
      }
    }
  }, []);

  const hasConfiguredKey =
    providerConfig.provider === "local" ||
    health.hasServerGeminiKey ||
    (providerConfig.provider === "openai-compatible"
      ? Boolean(providerConfig.baseUrl?.trim() && providerConfig.model?.trim())
      : Boolean(providerConfig.apiKey?.trim()));

  const runAnalysis = useCallback(
    async (
      targetImage: ProcessedImage,
      overrideStyle?: PromptStyle,
      overrideDetail?: DetailLevel
    ) => {
      setIsAnalyzing(true);
      setAnalysisError(null);
      setAnalysisProgress(null);
      try {
        let analysis: PromptAnalysisResult;

        if (providerConfig.provider === "local" && !health.supportsServerLocalAI) {
          analysis = await analyzeImageInBrowser({
            dataUrl: targetImage.dataUrl,
            style: overrideStyle ?? style,
            detailLevel: overrideDetail ?? detailLevel,
            aspectRatio: targetImage.aspectRatio,
            customFocus: customFocus.trim() || undefined,
            onProgress: (status) => setAnalysisProgress(status),
          });
        } else if (!hasBackendApi) {
          analysis = await analyzeWithCloudInBrowser({
            imageBase64: targetImage.base64,
            mimeType: targetImage.mimeType,
            style: overrideStyle ?? style,
            detailLevel: overrideDetail ?? detailLevel,
            aspectRatioHint: targetImage.aspectRatio,
            customFocus: customFocus.trim() || undefined,
            providerConfig,
          });
        } else {
          const res = await fetch("/api/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageBase64: targetImage.base64,
              mimeType: targetImage.mimeType,
              style: overrideStyle ?? style,
              detailLevel: overrideDetail ?? detailLevel,
              aspectRatioHint: targetImage.aspectRatio,
              customFocus: customFocus.trim() || undefined,
              providerConfig,
            }),
          });

          const payload = await res.json();
          if (!res.ok) {
            if (payload?.code === "NO_API_KEY") {
              setSettingsOpen(true);
            }
            throw new Error(payload?.error || "AI 识别失败");
          }
          analysis = payload as PromptAnalysisResult;
        }

        setResult(analysis);
        setAnalysisError(null);
        setEditableEn(analysis.promptEn);
        setEditableZh(analysis.promptZh);

        const newItem: HistoryItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          thumbnailDataUrl: targetImage.thumbnailDataUrl,
          width: targetImage.width,
          height: targetImage.height,
          aspectRatio: targetImage.aspectRatio,
          result: analysis,
          editedEn: analysis.promptEn,
          editedZh: analysis.promptZh,
          createdAt: new Date().toISOString(),
        };
        persistHistory([newItem, ...history].slice(0, 16));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "识别请求失败";
        setAnalysisError(msg);
        showToast("error", msg);
      } finally {
        setIsAnalyzing(false);
        setAnalysisProgress(null);
      }
    },
    [
      customFocus,
      detailLevel,
      hasBackendApi,
      health.supportsServerLocalAI,
      history,
      persistHistory,
      providerConfig,
      showToast,
      style,
    ]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      try {
        setAnalysisError(null);
        const processed = await processImageBlob(file, file.name);
        setImage(processed);
        if (hasConfiguredKey) {
          void runAnalysis(processed);
        } else {
          setResult(null);
          showToast(
            "info",
            lang === "zh"
              ? "图片已载入，请先点击右上角「API 设置」填写 Key，然后点击识别"
              : "Image loaded! Configure an API Key in API Setup to run analysis."
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "图片读取失败";
        setAnalysisError(msg);
        showToast("error", msg);
      }
    },
    [hasConfiguredKey, lang, runAnalysis, showToast]
  );

  // Global Ctrl+V clipboard image paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleSelectFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleSelectFile]);

  const handleLoadUrl = async (url: string) => {
    setIsLoadingUrl(true);
    setAnalysisError(null);
    try {
      let processed: ProcessedImage;
      if (hasBackendApi) {
        const res = await fetch("/api/fetch-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageUrl: url }),
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || "图片链接加载失败");
        }
        processed = await processDataUrl(payload.dataUrl, "remote-image");
      } else {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`无法加载该图片链接 (${res.status})`);
        }
        const blob = await res.blob();
        processed = await processImageBlob(blob, "remote-image");
      }
      setImage(processed);
      if (hasConfiguredKey) {
        void runAnalysis(processed);
      } else {
        setResult(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? hasBackendApi
            ? err.message
            : "该图片链接禁止跨域访问，请右键复制图片后直接 Ctrl+V 粘贴或上传本地文件"
          : "加载失败";
      setAnalysisError(msg);
      showToast("error", msg);
    } finally {
      setIsLoadingUrl(false);
    }
  };

  const handleCopy = useCallback(
    async (text: string, label?: string): Promise<boolean> => {
      const ok = await copyToClipboard(text);
      if (ok) {
        showToast(
          "success",
          label ? `${t.copied}: ${label}` : t.copied
        );
      } else {
        showToast("error", t.copyFail);
      }
      return ok;
    },
    [showToast, t.copied, t.copyFail]
  );

  const handleRefine = async (
    direction: "enhance" | "sync_zh_to_en" | "sync_en_to_zh",
    instruction: string
  ) => {
    if (!editableEn.trim() && !editableZh.trim()) return;
    setIsRefining(true);
    try {
      let refined: { promptZh: string; promptEn: string };
      if (providerConfig.provider === "local" && !health.supportsServerLocalAI) {
        refined = await refinePromptsInBrowser({
          promptZh: editableZh,
          promptEn: editableEn,
          instruction,
          direction,
          style,
          providerConfig,
        });
      } else if (!hasBackendApi) {
        refined = await refineWithCloudInBrowser({
          promptZh: editableZh,
          promptEn: editableEn,
          instruction,
          direction,
          style,
          providerConfig,
        });
      } else {
        const res = await fetch("/api/refine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            promptZh: editableZh,
            promptEn: editableEn,
            instruction,
            direction,
            style,
            providerConfig,
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          if (payload?.code === "NO_API_KEY") {
            setSettingsOpen(true);
          }
          throw new Error(payload?.error || "微调失败");
        }
        refined = payload;
      }
      setEditableEn(refined.promptEn);
      setEditableZh(refined.promptZh);
      showToast(
        "success",
        lang === "zh" ? "中英双语提示词已更新同步" : "Bilingual prompts updated"
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "微调失败");
    } finally {
      setIsRefining(false);
    }
  };

  const handleSaveSettings = (next: ProviderConfig) => {
    setProviderConfig(next);
    try {
      localStorage.setItem(STORAGE_PROVIDER_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    showToast(
      "success",
      lang === "zh" ? "AI 接口配置已保存" : "Provider configuration saved"
    );
  };

  const handleToggleLang = () => {
    const next: UILang = lang === "zh" ? "en" : "zh";
    setLang(next);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleRestoreHistory = async (item: HistoryItem) => {
    setResult(item.result);
    setEditableEn(item.editedEn);
    setEditableZh(item.editedZh);
    try {
      const restoredImg = await processDataUrl(
        item.thumbnailDataUrl,
        "history-preview"
      );
      setImage({
        ...restoredImg,
        width: item.width,
        height: item.height,
        aspectRatio: item.aspectRatio,
      });
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D12] text-zinc-100">
      <Navbar
        lang={lang}
        onToggleLang={handleToggleLang}
        hasServerKey={health.hasServerGeminiKey}
        providerConfig={providerConfig}
        historyCount={history.length}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Compact Studio Hero Banner */}
        <section className="mb-6 rounded-2xl border border-white/8 bg-gradient-to-br from-[#141826] via-[#11141E] to-[#0E1018] px-5 py-5 sm:px-6">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.heroBadge}</span>
          </div>
          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
            {t.heroHeadline}
          </h1>
          <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
            {t.heroDesc}
          </p>
        </section>

        {/* Two-Column Studio Workspace */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ImageStage
              lang={lang}
              image={image}
              style={style}
              detailLevel={detailLevel}
              customFocus={customFocus}
              isAnalyzing={isAnalyzing}
              isLoadingUrl={isLoadingUrl}
              onStyleChange={setStyle}
              onDetailChange={setDetailLevel}
              onCustomFocusChange={setCustomFocus}
              onSelectFile={handleSelectFile}
              onLoadUrl={handleLoadUrl}
              onClearImage={() => {
                setImage(null);
                setResult(null);
                setAnalysisError(null);
                setEditableEn("");
                setEditableZh("");
              }}
              onAnalyze={() => {
                if (image) void runAnalysis(image);
              }}
            />
          </div>

          <div className="lg:col-span-7">
            <PromptWorkbench
              lang={lang}
              result={result}
              analysisError={analysisError}
              analysisProgress={analysisProgress}
              editableEn={editableEn}
              editableZh={editableZh}
              isAnalyzing={isAnalyzing}
              isRefining={isRefining}
              style={style}
              onChangeEn={setEditableEn}
              onChangeZh={setEditableZh}
              onCopy={handleCopy}
              onRefine={handleRefine}
              onRetryAnalyze={() => {
                if (image) void runAnalysis(image);
              }}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </div>
        </div>
      </main>

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          lang={lang}
          hasServerKey={health.hasServerGeminiKey}
          detectedProxy={health.detectedProxy}
          localModelCached={health.localModelCached}
          supportedGeminiModels={health.supportedGeminiModels}
          config={providerConfig}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <HistoryDrawer
        open={historyOpen}
        lang={lang}
        items={history}
        onClose={() => setHistoryOpen(false)}
        onRestore={handleRestoreHistory}
        onClearAll={() => persistHistory([])}
        onDeleteItem={(id) =>
          persistHistory(history.filter((item) => item.id !== id))
        }
        onCopy={handleCopy}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-white/15 bg-[#161A26]/95 px-4 py-3 text-xs font-medium text-white shadow-2xl backdrop-blur-md">
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : toast.type === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-zinc-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
