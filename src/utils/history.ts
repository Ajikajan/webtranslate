export interface TranslationHistoryItem {
  id: string;
  type: "translation";
  sourceLang: string;
  sourceLangName: string;
  targetLang: string;
  targetLangName: string;
  tone: string;
  sourceText: string;
  translatedText: string;
  createdAt: number;
}

export interface ConversionHistoryItem {
  id: string;
  type: "conversion";
  toolId: string;
  toolName: string;
  inputNames: string[];
  outputName: string;
  inputSize: number;
  outputSize: number;
  createdAt: number;
}

export type HistoryItem = TranslationHistoryItem | ConversionHistoryItem;

const STORAGE_KEY = "verbafile_history_v1";
const MAX_ITEMS = 80;

export function loadHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HistoryItem =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        (item.type === "translation" || item.type === "conversion")
    );
  } catch {
    return [];
  }
}

export function saveHistory(items: HistoryItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function appendHistoryItem(item: HistoryItem): HistoryItem[] {
  const existing = loadHistory();
  const next = [item, ...existing.filter((e) => e.id !== item.id)].slice(0, MAX_ITEMS);
  saveHistory(next);
  return next;
}

export function removeHistoryItem(id: string): HistoryItem[] {
  const next = loadHistory().filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function clearAllHistory(): HistoryItem[] {
  saveHistory([]);
  return [];
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Baru saja";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} menit lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
  const d = new Date(timestamp);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
