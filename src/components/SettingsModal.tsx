import { Cpu, Eye, EyeOff, Globe, KeyRound, Server, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { AIProvider, ProviderConfig } from "../../shared/types.js";
import { UI_TEXT, type UILang } from "../i18n/ui.js";

interface SettingsModalProps {
  open: boolean;
  lang: UILang;
  hasServerKey: boolean;
  detectedProxy: string | null;
  localModelCached: boolean;
  supportedGeminiModels: string[];
  config: ProviderConfig;
  onSave: (next: ProviderConfig) => void;
  onClose: () => void;
}

const OPENAI_PRESETS = [
  {
    label: "智谱 BigModel (glm-4v-flash 免费)",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4v-flash",
  },
  {
    label: "硅基流动 SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-VL-72B-Instruct",
  },
  {
    label: "通义 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-vl-max",
  },
  {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.5-flash",
  },
  {
    label: "本地 Ollama",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5vl:7b",
  },
];

export function SettingsModal({
  open,
  lang,
  hasServerKey,
  detectedProxy,
  localModelCached,
  supportedGeminiModels,
  config,
  onSave,
  onClose,
}: SettingsModalProps) {
  const t = UI_TEXT[lang];
  const defaultGemini = supportedGeminiModels[0] || "gemini-4-hydrogen";

  const [provider, setProvider] = useState<AIProvider>(config.provider);
  const [apiKey, setApiKey] = useState(config.apiKey ?? "");
  const [geminiModel, setGeminiModel] = useState(
    config.provider === "gemini" && config.model ? config.model : defaultGemini
  );
  const [geminiBaseUrl, setGeminiBaseUrl] = useState(
    config.provider === "gemini" ? (config.baseUrl ?? "") : ""
  );
  const [openaiModel, setOpenaiModel] = useState(
    config.provider === "openai-compatible" && config.model
      ? config.model
      : "glm-4v-flash"
  );
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(
    config.provider === "openai-compatible" && config.baseUrl
      ? config.baseUrl
      : "https://open.bigmodel.cn/api/paas/v4"
  );
  const [proxyUrl, setProxyUrl] = useState(config.proxyUrl ?? "");
  const [showKey, setShowKey] = useState(false);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (provider === "local") {
      onSave({
        provider: "local",
        apiKey: apiKey.trim() || undefined,
        proxyUrl: proxyUrl.trim() || undefined,
      });
      onClose();
      return;
    }

    onSave({
      provider,
      apiKey: apiKey.trim(),
      model: (provider === "gemini" ? geminiModel : openaiModel).trim(),
      baseUrl:
        (provider === "gemini" ? geminiBaseUrl : openaiBaseUrl).trim() ||
        undefined,
      proxyUrl: proxyUrl.trim() || undefined,
    });
    onClose();
  };

  const handleResetLocal = () => {
    setProvider("local");
    setApiKey("");
    setGeminiBaseUrl("");
    setProxyUrl("");
    onSave({
      provider: "local",
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#131620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-indigo-400" />
            <h2 className="text-base font-semibold text-white">{t.settingsTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-6">
          <p className="text-xs leading-relaxed text-zinc-400">{t.settingsDesc}</p>

          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/30 p-1">
            <button
              type="button"
              onClick={() => setProvider("local")}
              className={`rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                provider === "local"
                  ? "bg-emerald-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.providerFreeLocal}
            </button>
            <button
              type="button"
              onClick={() => setProvider("gemini")}
              className={`rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                provider === "gemini"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.providerGemini}
            </button>
            <button
              type="button"
              onClick={() => setProvider("openai-compatible")}
              className={`rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                provider === "openai-compatible"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.providerOpenAI}
            </button>
          </div>

          {provider === "local" ? (
            <div className="space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <Cpu className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-semibold text-emerald-200">
                      {lang === "zh"
                        ? "完全免费 · 无需任何 API Key"
                        : "100% Free · Zero API Key Required"}
                    </h3>
                    <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      {localModelCached
                        ? lang === "zh"
                          ? "本地视觉模型已缓存"
                          : "Model Cached"
                        : lang === "zh"
                          ? "首次识图自动缓存"
                          : "Auto-caches on first run"}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-300">
                    {lang === "zh"
                      ? "在您本机直接运行开源 Florence-2 视觉理解模型 + Opus-MT 神经翻译 + 像素级主色调提取，不消耗任何付费额度，断网后也可继续使用。"
                      : "Runs open-source Florence-2 vision understanding, Opus-MT neural translation, and pixel palette extraction locally on your machine with zero keys."}
                  </p>
                  <div className="flex items-center gap-1.5 pt-1 text-[11px] text-emerald-300/90">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {lang === "zh"
                        ? "支持中文 & 英文双语提示词、主体识别、Midjourney/SD 格式及一键复制。"
                        : "Supports bilingual EN/CN prompts, object tags, MJ/SD styles & one-click copy."}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : provider === "gemini" ? (
            <div className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.geminiModelLabel}
                </label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-500"
                >
                  {supportedGeminiModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                      {m === "gemini-4-hydrogen" ? " (推荐 · 平衡高速)" : ""}
                      {m === "gemini-4-neon" ? " (旗舰精准)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {lang === "zh"
                    ? "自定义 Gemini 接口地址 / 中转域名（可选）"
                    : "Custom Gemini Base URL (Optional)"}
                </label>
                <input
                  type="url"
                  value={geminiBaseUrl}
                  onChange={(e) => setGeminiBaseUrl(e.target.value)}
                  placeholder="留空则使用官方 https://generativelanguage.googleapis.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                  <Server className="h-3.5 w-3.5" />
                  <span>{t.quickPresets}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OPENAI_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setOpenaiBaseUrl(preset.baseUrl);
                        setOpenaiModel(preset.model);
                      }}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-indigo-400/40 hover:bg-indigo-500/15 hover:text-white"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.baseUrlLabel}
                </label>
                <input
                  type="url"
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  required
                  className="w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 font-mono text-xs text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.customModelLabel}
                </label>
                <input
                  type="text"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="glm-4v-flash"
                  required
                  className="w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 font-mono text-xs text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}

          {provider !== "local" && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {t.apiKeyLabel}
                </label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      provider === "gemini" && hasServerKey
                        ? t.apiKeyPlaceholderServerReady
                        : t.apiKeyPlaceholderNeed
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#0B0D12] py-2.5 pr-10 pl-3.5 font-mono text-xs text-zinc-100 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute inset-y-0 right-2.5 flex items-center text-zinc-400 hover:text-zinc-200"
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/8 bg-[#0B0D12]/80 p-3.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                    <Globe className="h-3.5 w-3.5 text-indigo-400" />
                    {lang === "zh" ? "网络代理（自动读取系统代理）" : "Outbound Proxy (Auto-detected)"}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[10px] ${
                      detectedProxy
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-white/6 text-zinc-400"
                    }`}
                  >
                    {detectedProxy
                      ? detectedProxy
                      : lang === "zh"
                        ? "直连 (无系统代理)"
                        : "Direct"}
                  </span>
                </div>
                <input
                  type="text"
                  value={proxyUrl}
                  onChange={(e) => setProxyUrl(e.target.value)}
                  placeholder={
                    detectedProxy
                      ? `留空自动使用系统代理 ${detectedProxy}`
                      : "可选，如 http://127.0.0.1:7890"
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#131620] px-3 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleResetLocal}
              className="text-xs text-zinc-400 underline-offset-4 hover:text-emerald-300 hover:underline"
            >
              {lang === "zh" ? "切回默认免费本地 AI" : "Reset to Free Local AI"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
              >
                {t.close}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500"
              >
                {t.saveSettings}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
