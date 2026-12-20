import { useState, useCallback, useEffect } from "react";
import { Menu, X } from "lucide-react";
import TranslatorView from "./components/TranslatorView";
import ConverterView from "./components/ConverterView";
import HistoryView from "./components/HistoryView";
import {
  appendHistoryItem,
  clearAllHistory,
  loadHistory,
  removeHistoryItem,
  type HistoryItem,
  type TranslationHistoryItem,
} from "./utils/history";

type ActiveTab = "translator" | "converter" | "pdf" | "history";

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("translator");
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [reopenedTranslation, setReopenedTranslation] = useState<{
    sourceLang?: string;
    targetLang?: string;
    sourceText?: string;
    translatedText?: string;
    tone?: "natural" | "formal" | "casual" | "academic" | "business";
  } | null>(null);

  useEffect(() => {
    setHistoryItems(loadHistory());
  }, []);

  const handleSaveHistory = useCallback((item: HistoryItem) => {
    setHistoryItems(appendHistoryItem(item));
  }, []);

  const handleDeleteHistory = useCallback((id: string) => {
    setHistoryItems(removeHistoryItem(id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistoryItems(clearAllHistory());
  }, []);

  const navigateTo = (tab: ActiveTab, toolId: string | null = null) => {
    setActiveTab(tab);
    setSelectedToolId(toolId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleOpenTranslation = (item: TranslationHistoryItem) => {
    const validTones = new Set(["natural", "formal", "casual", "academic", "business"]);
    const tone = validTones.has(item.tone)
      ? (item.tone as "natural" | "formal" | "casual" | "academic" | "business")
      : "natural";
    setReopenedTranslation({
      sourceLang: item.sourceLang,
      targetLang: item.targetLang,
      sourceText: item.sourceText,
      translatedText: item.translatedText,
      tone,
    });
    navigateTo("translator");
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "translator", label: "Penerjemah" },
    { id: "converter", label: "Konverter File" },
    { id: "pdf", label: "Alat PDF" },
    { id: "history", label: "Riwayat" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#0F172A]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => navigateTo("translator")}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 rounded"
          >
            VerbaFile
          </button>

          {/* Zone 2: 4 single-line text nav links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id, null)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? "text-slate-900 border-[#1D4ED8]"
                      : "text-slate-600 border-transparent hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo("converter", "pdf-to-word")}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Konversi Cepat
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu navigasi"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden w-10 h-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Navigasi mobile"
            className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-1"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id, null)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                  activeTab === item.id
                    ? "bg-blue-50 text-[#1D4ED8]"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigateTo("converter", "pdf-to-word")}
              className="mt-2 w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg"
            >
              Konversi Cepat
            </button>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {activeTab === "translator" && (
          <TranslatorView
            initialState={reopenedTranslation}
            onSaveHistory={handleSaveHistory}
            onJumpToConverter={() => navigateTo("converter", null)}
          />
        )}

        {(activeTab === "converter" || activeTab === "pdf") && (
          <ConverterView
            mode={activeTab === "pdf" ? "pdf" : "all"}
            selectedToolId={selectedToolId}
            onSelectTool={setSelectedToolId}
            onSaveHistory={handleSaveHistory}
          />
        )}

        {activeTab === "history" && (
          <HistoryView
            items={historyItems}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearHistory}
            onOpenTranslation={handleOpenTranslation}
            onOpenTool={(toolId) => navigateTo("converter", toolId)}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>© 2026 VerbaFile</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigateTo("translator", null)}
              className="hover:text-slate-900 transition-colors"
            >
              Penerjemah
            </button>
            <button
              type="button"
              onClick={() => navigateTo("converter", null)}
              className="hover:text-slate-900 transition-colors"
            >
              Konverter File
            </button>
            <button
              type="button"
              onClick={() => navigateTo("pdf", null)}
              className="hover:text-slate-900 transition-colors"
            >
              Alat PDF
            </button>
            <button
              type="button"
              onClick={() => navigateTo("history", null)}
              className="hover:text-slate-900 transition-colors"
            >
              Riwayat
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
