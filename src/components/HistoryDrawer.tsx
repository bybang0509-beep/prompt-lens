import { Check, Copy, History, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { PromptAnalysisResult } from "../../shared/types.js";
import { UI_TEXT, type UILang } from "../i18n/ui.js";

export interface HistoryItem {
  id: string;
  thumbnailDataUrl: string;
  width: number;
  height: number;
  aspectRatio: string;
  result: PromptAnalysisResult;
  editedEn: string;
  editedZh: string;
  createdAt: string;
}

interface HistoryDrawerProps {
  open: boolean;
  lang: UILang;
  items: HistoryItem[];
  onClose: () => void;
  onRestore: (item: HistoryItem) => void;
  onClearAll: () => void;
  onDeleteItem: (id: string) => void;
  onCopy: (text: string, label?: string) => Promise<boolean>;
}

export function HistoryDrawer({
  open,
  lang,
  items,
  onClose,
  onRestore,
  onClearAll,
  onDeleteItem,
  onCopy,
}: HistoryDrawerProps) {
  const t = UI_TEXT[lang];
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleQuickCopy = async (id: string, text: string, label: string) => {
    const ok = await onCopy(text, label);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 1500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#131620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-white">
              {t.historyTitle} ({items.length})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs text-zinc-400 hover:text-rose-400"
              >
                {t.clearHistory}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/8 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-400">
              {t.historyEmpty}
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/8 bg-[#0B0D12]/90 p-3 transition hover:border-white/20"
              >
                <div className="flex gap-3">
                  <img
                    src={item.thumbnailDataUrl}
                    alt={item.result.titleZh}
                    className="h-16 w-16 shrink-0 rounded-lg border border-white/10 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-xs font-semibold text-white">
                        {lang === "zh"
                          ? item.result.titleZh
                          : item.result.titleEn}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">
                      {lang === "zh" ? item.editedZh : item.editedEn}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onRestore(item);
                          onClose();
                        }}
                        className="rounded-md bg-indigo-600/80 px-2 py-1 text-[10px] font-medium text-white hover:bg-indigo-500"
                      >
                        {t.restoreItem}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickCopy(
                            `${item.id}-en`,
                            item.editedEn,
                            "EN Prompt"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                      >
                        {copiedId === `${item.id}-en` ? (
                          <Check className="h-2.5 w-2.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>EN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickCopy(
                            `${item.id}-zh`,
                            item.editedZh,
                            "中文提示词"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                      >
                        {copiedId === `${item.id}-zh` ? (
                          <Check className="h-2.5 w-2.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>中文</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
