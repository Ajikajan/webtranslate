import { useMemo, useState } from "react";
import { ArrowRight, Copy, Check, Trash2, Search, RotateCcw } from "lucide-react";
import { formatRelativeTime, type HistoryItem, type TranslationHistoryItem } from "../utils/history";
import { formatBytes } from "../utils/converters/textData";

interface HistoryViewProps {
  items: HistoryItem[];
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onOpenTranslation: (item: TranslationHistoryItem) => void;
  onOpenTool: (toolId: string) => void;
}

export default function HistoryView({
  items,
  onDelete,
  onClearAll,
  onOpenTranslation,
  onOpenTool,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<"all" | "translation" | "conversion">("all");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== "all" && item.type !== filter) return false;
      if (!q) return true;
      if (item.type === "translation") {
        return (
          item.sourceText.toLowerCase().includes(q) ||
          item.translatedText.toLowerCase().includes(q) ||
          item.targetLangName.toLowerCase().includes(q) ||
          item.sourceLangName.toLowerCase().includes(q)
        );
      }
      return (
        item.toolName.toLowerCase().includes(q) ||
        item.outputName.toLowerCase().includes(q) ||
        item.inputNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [items, filter, query]);

  const counts = useMemo(
    () => ({
      all: items.length,
      translation: items.filter((i) => i.type === "translation").length,
      conversion: items.filter((i) => i.type === "conversion").length,
    }),
    [items]
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Riwayat Aktivitas
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Disimpan secara lokal di browser Anda agar mudah dibuka kembali kapan saja.
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                >
                  Ya, Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50/40 transition-colors whitespace-nowrap"
              >
                Bersihkan Riwayat
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-6">
        <div
          role="tablist"
          aria-label="Filter riwayat"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
        >
          {(
            [
              { id: "all", label: `Semua (${counts.all})` },
              { id: "translation", label: `Terjemahan (${counts.translation})` },
              { id: "conversion", label: `Konversi (${counts.conversion})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                filter === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari teks, bahasa, atau nama file..."
            aria-label="Cari riwayat"
            className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15"
          />
        </div>
      </div>

      {/* Items List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-900">
            {items.length === 0 ? "Belum ada riwayat tersimpan" : "Tidak ada hasil yang cocok"}
          </p>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? "Simpan hasil terjemahan atau jalankan konversi file untuk melihat catatannya di sini."
              : "Coba ubah kata kunci pencarian atau pilih kategori filter yang lain."}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {filtered.map((item) =>
            item.type === "translation" ? (
              <div key={item.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">Terjemahan</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.sourceLangName} ke {item.targetLangName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{item.tone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatRelativeTime(item.createdAt)}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenTranslation(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Buka
                    </button>
                    <button
                      type="button"
                      aria-label={`Salin hasil terjemahan ${item.targetLangName}`}
                      onClick={() => handleCopy(item.id, item.translatedText)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus riwayat terjemahan ${item.sourceText.slice(0, 20)}`}
                      onClick={() => onDelete(item.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                    {item.sourceText}
                  </p>
                  <p className="text-sm text-slate-900 font-medium line-clamp-3 leading-relaxed">
                    {item.translatedText}
                  </p>
                </div>
              </div>
            ) : (
              <div key={item.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-semibold text-slate-800">{item.toolName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatRelativeTime(item.createdAt)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-900">
                      <span className="truncate max-w-[260px] text-slate-600">
                        {item.inputNames.join(", ")}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium truncate max-w-[260px]">
                        {item.outputName}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                      {formatBytes(item.inputSize)} → {formatBytes(item.outputSize)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenTool(item.toolId)}
                      className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      Pakai Lagi
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus riwayat konversi ${item.outputName}`}
                      onClick={() => onDelete(item.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
