import { useState, useRef, useEffect, useCallback } from "react";
import {
  ArrowLeftRight,
  Copy,
  Check,
  Volume2,
  Square,
  Mic,
  MicOff,
  Trash2,
  Upload,
  Bookmark,
  Download,
  Loader2,
  Plus,
  X,
  ArrowRight,
  Camera,
  FileText,
} from "lucide-react";
import LanguagePicker from "./LanguagePicker";
import ImageScanTranslator from "./ImageScanTranslator";
import {
  findLanguageByCode,
  resolveLanguageDisplay,
  resolveLanguageLabel,
  SAMPLE_PHRASES,
} from "../data/languages";
import { extractDocumentTextForTranslator, textToDocxBlob, textToPdfBlob } from "../utils/converters/docHelpers";
import type { TranslationHistoryItem } from "../utils/history";

type ToneKey = "natural" | "formal" | "casual" | "academic" | "business";

const TONE_OPTIONS: Array<{ id: ToneKey; label: string }> = [
  { id: "natural", label: "Natural" },
  { id: "formal", label: "Formal" },
  { id: "casual", label: "Santai" },
  { id: "academic", label: "Akademis" },
  { id: "business", label: "Bisnis" },
];

interface TranslatorViewProps {
  initialState?: {
    sourceLang?: string;
    targetLang?: string;
    sourceText?: string;
    translatedText?: string;
    tone?: ToneKey;
  } | null;
  onSaveHistory: (item: TranslationHistoryItem) => void;
  onJumpToConverter: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function TranslatorView({
  initialState,
  onSaveHistory,
  onJumpToConverter,
}: TranslatorViewProps) {
  const [sourceLang, setSourceLang] = useState(initialState?.sourceLang || "auto");
  const [targetLang, setTargetLang] = useState(initialState?.targetLang || "en");
  const [extraTargets, setExtraTargets] = useState<string[]>([]);
  const [extraOutputs, setExtraOutputs] = useState<Record<string, { text: string; loading: boolean; error: string }>>({});
  const [tone, setTone] = useState<ToneKey>(initialState?.tone || "natural");
  const [sourceText, setSourceText] = useState(initialState?.sourceText || "");
  const [translatedText, setTranslatedText] = useState(initialState?.translatedText || "");
  const [realtimeEnabled, setRealtimeEnabled] = useState(true);
  const [isTranslating, setIsTranslating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [mode, setMode] = useState<"text" | "scan">("text");

  const abortRef = useRef<AbortController | null>(null);
  const extraAbortRefs = useRef<Record<string, AbortController>>({});
  const docInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastTranslatedRef = useRef<string>("");
  const translationCacheRef = useRef<Map<string, string>>(new Map());

  // Sync if user re-opens a history entry
  useEffect(() => {
    if (!initialState) return;
    if (initialState.sourceLang) setSourceLang(initialState.sourceLang);
    if (initialState.targetLang) setTargetLang(initialState.targetLang);
    if (initialState.tone) setTone(initialState.tone);
    if (typeof initialState.sourceText === "string") setSourceText(initialState.sourceText);
    if (typeof initialState.translatedText === "string") {
      setTranslatedText(initialState.translatedText);
      lastTranslatedRef.current = `${initialState.sourceLang}|${initialState.targetLang}|${initialState.tone}|${initialState.sourceText}`;
    }
  }, [initialState]);

  const streamSingleTranslation = useCallback(
    async (
      text: string,
      src: string,
      tgt: string,
      selectedTone: ToneKey,
      signal: AbortSignal,
      onChunk: (full: string) => void
    ) => {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          sourceLang: resolveLanguageLabel(src),
          targetLang: resolveLanguageLabel(tgt),
          tone: selectedTone,
        }),
        signal,
      });

      if (!res.ok) {
        let message = "Gagal menerjemahkan teks.";
        try {
          const data = await res.json();
          if (data?.error) message = data.error;
        } catch {
          // keep fallback
        }
        throw new Error(message);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Koneksi streaming tidak tersedia.");
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      const processEventBlock = (evt: string) => {
        const lines = evt.split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(":") || !line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          const payload = JSON.parse(payloadStr) as { delta?: string; done?: boolean; error?: string };
          if (payload.error) throw new Error(payload.error);
          if (payload.delta) {
            accumulated += payload.delta;
            onChunk(accumulated);
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";
        for (const evt of events) {
          processEventBlock(evt);
        }
      }
      if (buffer.trim()) {
        processEventBlock(buffer);
      }
      return accumulated;
    },
    []
  );

  const setCachedTranslation = useCallback((cacheKey: string, value: string) => {
    const cache = translationCacheRef.current;
    if (cache.has(cacheKey)) cache.delete(cacheKey);
    cache.set(cacheKey, value);
    if (cache.size > 150) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
  }, []);

  const runTranslate = useCallback(
    async (textOverride?: string, srcOverride?: string, tgtOverride?: string, toneOverride?: ToneKey) => {
      const text = (textOverride ?? sourceText).trim();
      const src = srcOverride ?? sourceLang;
      const tgt = tgtOverride ?? targetLang;
      const selectedTone = toneOverride ?? tone;

      if (!text) {
        setTranslatedText("");
        setErrorMsg("");
        setExtraOutputs({});
        return;
      }

      // Fire extra comparison targets in true parallel alongside main target
      for (const extraTgt of extraTargets) {
        const extraKey = `${src}|${extraTgt}|${selectedTone}|${text}`;
        const cachedExtra = translationCacheRef.current.get(extraKey);
        extraAbortRefs.current[extraTgt]?.abort();

        if (cachedExtra !== undefined) {
          setExtraOutputs((prev) => ({
            ...prev,
            [extraTgt]: { text: cachedExtra, loading: false, error: "" },
          }));
          continue;
        }

        const extraCtrl = new AbortController();
        extraAbortRefs.current[extraTgt] = extraCtrl;

        setExtraOutputs((prev) => ({
          ...prev,
          [extraTgt]: { text: "", loading: true, error: "" },
        }));

        streamSingleTranslation(text, src, extraTgt, selectedTone, extraCtrl.signal, (partial) => {
          setExtraOutputs((prev) => ({
            ...prev,
            [extraTgt]: { text: partial, loading: true, error: "" },
          }));
        })
          .then((finalText) => {
            if (finalText) setCachedTranslation(extraKey, finalText);
            setExtraOutputs((prev) => ({
              ...prev,
              [extraTgt]: { text: finalText, loading: false, error: "" },
            }));
          })
          .catch((err) => {
            if ((err as { name?: string })?.name === "AbortError") return;
            setExtraOutputs((prev) => ({
              ...prev,
              [extraTgt]: {
                text: "",
                loading: false,
                error: err instanceof Error ? err.message : "Gagal menerjemahkan.",
              },
            }));
          });
      }

      const mainKey = `${src}|${tgt}|${selectedTone}|${text}`;
      const cachedMain = translationCacheRef.current.get(mainKey);
      abortRef.current?.abort();

      if (cachedMain !== undefined) {
        setErrorMsg("");
        setTranslatedText(cachedMain);
        setIsTranslating(false);
        lastTranslatedRef.current = mainKey;
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      setIsTranslating(true);
      setErrorMsg("");
      setTranslatedText("");

      try {
        const finalText = await streamSingleTranslation(
          text,
          src,
          tgt,
          selectedTone,
          controller.signal,
          (partial) => {
            setTranslatedText(partial);
          }
        );
        if (finalText) setCachedTranslation(mainKey, finalText);
        lastTranslatedRef.current = mainKey;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan saat menerjemahkan.");
      } finally {
        if (abortRef.current === controller) setIsTranslating(false);
      }
    },
    [sourceText, sourceLang, targetLang, tone, extraTargets, streamSingleTranslation, setCachedTranslation]
  );

  // Realtime debounced translation (faster 200ms response for short phrases, immediate on cache hit)
  useEffect(() => {
    if (!realtimeEnabled) return;
    const trimmed = sourceText.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setTranslatedText("");
      setErrorMsg("");
      setIsTranslating(false);
      return;
    }
    const key = `${sourceLang}|${targetLang}|${tone}|${trimmed}`;
    if (key === lastTranslatedRef.current && extraTargets.length === 0) return;

    if (translationCacheRef.current.has(key) && extraTargets.length === 0) {
      runTranslate(trimmed, sourceLang, targetLang, tone);
      return;
    }

    const delayMs = trimmed.length <= 200 ? 200 : 320;
    const timer = window.setTimeout(() => {
      runTranslate(trimmed, sourceLang, targetLang, tone);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [sourceText, sourceLang, targetLang, tone, realtimeEnabled, extraTargets, runTranslate]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      Object.values(extraAbortRefs.current).forEach((c) => c.abort());
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
    };
  }, []);

  const handleSwap = () => {
    const nextSrc = targetLang;
    const nextTgt = sourceLang === "auto" ? "id" : sourceLang;
    const nextText = translatedText;
    setSourceLang(nextSrc);
    setTargetLang(nextTgt);
    if (nextText) {
      setSourceText(nextText);
      setTranslatedText(sourceText);
      lastTranslatedRef.current = "";
    }
  };

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSpeak = (key: string, text: string, langCode: string) => {
    if (!("speechSynthesis" in window) || !text.trim()) return;
    if (speakingKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingKey(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const meta = findLanguageByCode(langCode);
    utter.lang = meta?.speechCode || (langCode !== "auto" ? langCode : "id-ID");
    utter.onend = () => setSpeakingKey(null);
    utter.onerror = () => setSpeakingKey(null);
    setSpeakingKey(key);
    window.speechSynthesis.speak(utter);
  };

  const handleToggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg("Browser Anda belum mendukung input suara langsung. Coba gunakan Chrome atau Edge.");
      return;
    }
    const rec = new SpeechRec();
    const meta = findLanguageByCode(sourceLang);
    rec.lang = meta?.speechCode || "id-ID";
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(" ");
      setSourceText(transcript);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const handleUploadDoc = async (file: File | undefined) => {
    if (!file) return;
    setIsExtractingDoc(true);
    setErrorMsg("");
    try {
      const extracted = await extractDocumentTextForTranslator(file);
      if (!extracted.trim()) {
        setErrorMsg("Tidak ada teks yang dapat diekstrak dari dokumen ini. Coba gunakan fitur OCR di menu Alat PDF.");
      } else {
        setSourceText(extracted.slice(0, 24000));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membaca dokumen.");
    } finally {
      setIsExtractingDoc(false);
    }
  };

  const handleSave = () => {
    if (!sourceText.trim() || !translatedText.trim()) return;
    onSaveHistory({
      id: `tr_${Date.now()}`,
      type: "translation",
      sourceLang,
      sourceLangName: resolveLanguageDisplay(sourceLang),
      targetLang,
      targetLangName: resolveLanguageDisplay(targetLang),
      tone,
      sourceText: sourceText.trim(),
      translatedText: translatedText.trim(),
      createdAt: Date.now(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleDownloadResult = async (format: "txt" | "docx" | "pdf") => {
    setDownloadMenuOpen(false);
    if (!translatedText.trim()) return;
    const base = `terjemahan-${targetLang}`;
    if (format === "txt") {
      downloadBlob(new Blob([translatedText], { type: "text/plain;charset=utf-8" }), `${base}.txt`);
    } else if (format === "docx") {
      downloadBlob(await textToDocxBlob(translatedText, `Terjemahan (${resolveLanguageDisplay(targetLang)})`), `${base}.docx`);
    } else {
      downloadBlob(await textToPdfBlob(translatedText, "a4", `Terjemahan (${resolveLanguageDisplay(targetLang)})`), `${base}.pdf`);
    }
  };

  const handleAddExtraTarget = () => {
    if (extraTargets.length >= 2) return;
    const defaults = ["ja", "ar", "ko", "fr", "de"].filter((c) => c !== targetLang && !extraTargets.includes(c));
    const next = defaults[0] || "es";
    setExtraTargets((prev) => [...prev, next]);
  };

  const handleRemoveExtraTarget = (code: string) => {
    extraAbortRefs.current[code]?.abort();
    setExtraTargets((prev) => prev.filter((c) => c !== code));
    setExtraOutputs((prev) => {
      const copy = { ...prev };
      delete copy[code];
      return copy;
    });
  };

  const sourceRtl = Boolean(findLanguageByCode(sourceLang)?.rtl);
  const targetRtl = Boolean(findLanguageByCode(targetLang)?.rtl);
  const wordCount = sourceText.trim() ? sourceText.trim().split(/\s+/).length : 0;

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-16">
      {/* Focused Editorial Heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7">
        <div className="max-w-2xl">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900"
            style={{ textWrap: "balance" }}
          >
            Terjemahkan seluruh bahasa dunia secara realtime
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            Dukungan lebih dari 115 bahasa global dan daerah dengan hasil streaming instan, suara, serta ekspor dokumen langsung.
          </p>
        </div>

        <button
          type="button"
          onClick={onJumpToConverter}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-blue-800 transition-colors self-start md:self-auto whitespace-nowrap shrink-0"
        >
          Buka Konverter File
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher + Tone + Realtime Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2.5 max-w-full">
          <div
            role="tablist"
            aria-label="Mode penerjemah"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "text"}
              onClick={() => setMode("text")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === "text"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Teks & Dokumen
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "scan"}
              onClick={() => setMode("scan")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === "scan"
                  ? "bg-white text-[#1D4ED8] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Scan Gambar
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Gaya terjemahan"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
          >
          {TONE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={tone === opt.id}
              onClick={() => setTone(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tone === opt.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
          </div>
        </div>

        {mode === "text" && (
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={realtimeEnabled}
                onChange={(e) => setRealtimeEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              Terjemah Otomatis
            </label>

            <button
              type="button"
              onClick={handleAddExtraTarget}
              disabled={extraTargets.length >= 2}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Bandingkan Bahasa
            </button>
          </div>
        )}
      </div>

      {mode === "scan" ? (
        <ImageScanTranslator
          sourceLang={sourceLang}
          targetLang={targetLang}
          tone={tone}
          onSourceLangChange={setSourceLang}
          onTargetLangChange={setTargetLang}
          onSwapLanguages={handleSwap}
          onSaveHistory={onSaveHistory}
          onOpenInTextTranslator={({ sourceText: sText, translatedText: tText }) => {
            setSourceText(sText);
            setTranslatedText(tText);
            lastTranslatedRef.current = `${sourceLang}|${targetLang}|${tone}|${sText.trim()}`;
            setMode("text");
          }}
        />
      ) : (
        <>
      {/* Main Split Translation Workbench */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        {/* Language Header Strip */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-slate-200">
          <div className="flex-1 min-w-0">
            <LanguagePicker
              id="source-language-picker"
              label="Bahasa sumber"
              value={sourceLang}
              onChange={setSourceLang}
              includeAuto
            />
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Tukar bahasa sumber dan tujuan"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 transition-colors shrink-0"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div className="flex-1 min-w-0 flex justify-end sm:justify-start sm:pl-2">
            <LanguagePicker
              id="target-language-picker"
              label="Bahasa tujuan"
              value={targetLang}
              onChange={setTargetLang}
            />
          </div>
        </div>

        {/* Two-Column Text Areas */}
        <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-slate-200">
          {/* Source Pane */}
          <div className="flex flex-col min-h-[270px] sm:min-h-[300px] border-b md:border-b-0 border-slate-200">
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              dir={sourceRtl ? "rtl" : "ltr"}
              placeholder="Ketik, tempel teks, gunakan mikrofon, atau unggah dokumen PDF / Word untuk diterjemahkan..."
              aria-label="Teks sumber"
              className="flex-1 w-full p-5 sm:p-6 text-base sm:text-[17px] leading-relaxed text-slate-900 placeholder:text-slate-400 bg-transparent resize-none focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-100">
              <div className="flex items-center gap-1">
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv,.html,.json"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadDoc(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  disabled={isExtractingDoc}
                  title="Unggah file dokumen"
                  aria-label="Unggah dokumen untuk diterjemahkan"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                >
                  {isExtractingDoc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Dokumen
                </button>

                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  aria-label={isListening ? "Hentikan input suara" : "Input suara"}
                  className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors ${
                    isListening
                      ? "bg-red-50 text-red-600"
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleSpeak("src", sourceText, sourceLang)}
                  disabled={!sourceText.trim()}
                  aria-label="Dengarkan teks sumber"
                  className="h-8 w-8 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 transition-colors"
                >
                  {speakingKey === "src" ? (
                    <Square className="w-3.5 h-3.5 fill-current text-[#1D4ED8]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                {sourceText && (
                  <button
                    type="button"
                    onClick={() => {
                      abortRef.current?.abort();
                      setSourceText("");
                      setTranslatedText("");
                      setExtraOutputs({});
                      setErrorMsg("");
                    }}
                    aria-label="Hapus teks sumber"
                    className="h-8 w-8 rounded-md flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {wordCount} kata · {sourceText.length.toLocaleString("id-ID")}
                </span>
                {!realtimeEnabled && (
                  <button
                    type="button"
                    onClick={() => runTranslate()}
                    disabled={!sourceText.trim() || isTranslating}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-blue-800 disabled:opacity-45 transition-colors whitespace-nowrap"
                  >
                    Terjemahkan
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Target Pane */}
          <div className="flex flex-col min-h-[270px] sm:min-h-[300px] bg-slate-50/55 rounded-b-2xl md:rounded-bl-none md:rounded-br-2xl">
            <div
              dir={targetRtl ? "rtl" : "ltr"}
              aria-live="polite"
              aria-label="Hasil terjemahan"
              className="flex-1 p-5 sm:p-6 text-base sm:text-[17px] leading-relaxed whitespace-pre-wrap break-words"
            >
              {errorMsg ? (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                  {errorMsg}
                </div>
              ) : translatedText ? (
                <span className="text-slate-900">{translatedText}</span>
              ) : isTranslating ? (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8]" />
                  Sedang menerjemahkan...
                </div>
              ) : (
                <span className="text-slate-400 select-none">
                  Hasil terjemahan akan muncul secara langsung di sini...
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200/70">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleCopy("main", translatedText)}
                  disabled={!translatedText}
                  aria-label="Salin hasil terjemahan"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md disabled:opacity-35 transition-colors whitespace-nowrap"
                >
                  {copiedKey === "main" ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Salin
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSpeak("tgt", translatedText, targetLang)}
                  disabled={!translatedText}
                  aria-label="Dengarkan hasil terjemahan"
                  className="h-8 w-8 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-35 transition-colors"
                >
                  {speakingKey === "tgt" ? (
                    <Square className="w-3.5 h-3.5 fill-current text-[#1D4ED8]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!translatedText || !sourceText.trim()}
                  aria-label="Simpan ke riwayat"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md disabled:opacity-35 transition-colors whitespace-nowrap"
                >
                  {savedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Disimpan
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" />
                      Simpan
                    </>
                  )}
                </button>
              </div>

              <div className="relative flex items-center gap-2">
                {isTranslating && translatedText && (
                  <span className="text-xs text-[#1D4ED8] inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Mengalir
                  </span>
                )}

                <button
                  type="button"
                  disabled={!translatedText}
                  onClick={() => setDownloadMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-200/60 rounded-md disabled:opacity-35 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh
                </button>

                {downloadMenuOpen && (
                  <div className="absolute right-0 bottom-full mb-1.5 z-40 w-44 bg-white border border-slate-200 rounded-lg shadow-lg py-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadResult("txt")}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Unduh sebagai TXT
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadResult("docx")}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Unduh sebagai Word (.docx)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadResult("pdf")}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Unduh sebagai PDF
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-language comparison panels */}
      {extraTargets.length > 0 && (
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {extraTargets.map((code, idx) => {
            const out = extraOutputs[code];
            const isRtl = Boolean(findLanguageByCode(code)?.rtl);
            return (
              <div key={`${code}-${idx}`} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100">
                  <LanguagePicker
                    label={`Bahasa tambahan ${idx + 1}`}
                    value={code}
                    onChange={(nextCode) => {
                      if (nextCode === code) return;
                      setExtraTargets((prev) => prev.map((c, i) => (i === idx ? nextCode : c)));
                    }}
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(`extra-${code}`, out?.text || "")}
                      disabled={!out?.text}
                      aria-label={`Salin terjemahan ${resolveLanguageDisplay(code)}`}
                      className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md disabled:opacity-30"
                    >
                      {copiedKey === `extra-${code}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveExtraTarget(code)}
                      aria-label={`Tutup panel ${resolveLanguageDisplay(code)}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div
                  dir={isRtl ? "rtl" : "ltr"}
                  className="p-4 text-sm leading-relaxed text-slate-800 min-h-[110px] whitespace-pre-wrap"
                >
                  {out?.error ? (
                    <span className="text-red-600">{out.error}</span>
                  ) : out?.text ? (
                    out.text
                  ) : out?.loading ? (
                    <span className="text-slate-400 inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Menerjemahkan...
                    </span>
                  ) : (
                    <span className="text-slate-400">Ketik teks untuk melihat perbandingan...</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sample quick-start phrases */}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        <span className="font-medium text-slate-700">Coba cepat:</span>
        {SAMPLE_PHRASES.map((sample) => (
          <button
            key={sample.label}
            type="button"
            onClick={() => {
              setSourceLang(sample.sourceLang);
              setTargetLang(sample.targetLang);
              setSourceText(sample.text);
              lastTranslatedRef.current = "";
              if (!realtimeEnabled) {
                runTranslate(sample.text, sample.sourceLang, sample.targetLang, tone);
              }
            }}
            className="text-slate-600 hover:text-[#1D4ED8] underline decoration-slate-300 underline-offset-4 hover:decoration-[#1D4ED8] transition-colors whitespace-nowrap"
          >
            {sample.label}
          </button>
        ))}
      </div>
        </>
      )}
    </section>
  );
}
