import { Aperture, History, KeyRound, Languages, Sparkles } from "lucide-react";
import type { ProviderConfig } from "../../shared/types.js";
import { UI_TEXT, type UILang } from "../i18n/ui.js";

interface NavbarProps {
  lang: UILang;
  onToggleLang: () => void;
  hasServerKey: boolean;
  providerConfig: ProviderConfig;
  historyCount: number;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
}

export function Navbar({
  lang,
  onToggleLang,
  hasServerKey,
  providerConfig,
  historyCount,
  onOpenSettings,
  onOpenHistory,
}: NavbarProps) {
  const t = UI_TEXT[lang];
  const isLocal = providerConfig.provider === "local";
  const hasLocalConfig =
    providerConfig.provider === "openai-compatible"
      ? Boolean(providerConfig.baseUrl?.trim() && providerConfig.model?.trim())
      : providerConfig.provider === "gemini"
        ? Boolean(providerConfig.apiKey?.trim())
        : true;

  const statusText = isLocal
    ? t.apiReadyFree
    : hasLocalConfig
      ? t.apiReadyLocal
      : hasServerKey
        ? t.apiReadyServer
        : t.apiNeedSetup;

  const isReady = isLocal || hasLocalConfig || hasServerKey;

  return (
    <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0B0D12]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
            <Aperture className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-white">
                {t.brandName}
              </span>
              <span className="hidden items-center gap-1 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300 sm:inline-flex">
                <Sparkles className="h-3 w-3" />
                CN / EN
              </span>
            </div>
            <p className="hidden text-xs text-zinc-400 sm:block">{t.brandSub}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              isReady
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                : "border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isReady ? "bg-emerald-400" : "animate-pulse bg-amber-400"
              }`}
            />
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{statusText}</span>
            <span className="md:hidden">{t.settingsBtn}</span>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <History className="h-3.5 w-3.5 text-zinc-400" />
            <span className="hidden sm:inline">{t.historyBtn}</span>
            {historyCount > 0 && (
              <span className="rounded-full bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                {historyCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08]"
            title="Switch Interface Language"
          >
            <Languages className="h-3.5 w-3.5 text-indigo-400" />
            <span>{lang === "zh" ? "EN" : "中文"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
