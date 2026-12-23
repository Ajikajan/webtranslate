import { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera,
  Upload,
  Loader2,
  Copy,
  Check,
  Download,
  Volume2,
  Square,
  Bookmark,
  Eye,
  ScanText,
  RefreshCw,
  ArrowLeftRight,
  ArrowRight,
  X,
} from "lucide-react";
import LanguagePicker from "./LanguagePicker";
import {
  findLanguageByCode,
  resolveLanguageDisplay,
  resolveLanguageLabel,
} from "../data/languages";
import type { TranslationHistoryItem } from "../utils/history";

type ToneKey = "natural" | "formal" | "casual" | "academic" | "business";

interface TranslatedImageBlock {
  original: string;
  translated: string;
  box_2d: [number, number, number, number];
}

interface ImageScanResult {
  detectedLanguage: string;
  originalText: string;
  translatedText: string;
  blocks: TranslatedImageBlock[];
}

interface PreparedImage {
  base64Data: string;
  mimeType: string;
  previewUrl: string;
  width: number;
  height: number;
  fileName: string;
}

interface ImageScanTranslatorProps {
  sourceLang: string;
  targetLang: string;
  tone: ToneKey;
  onSourceLangChange: (code: string) => void;
  onTargetLangChange: (code: string) => void;
  onSwapLanguages: () => void;
  onSaveHistory: (item: TranslationHistoryItem) => void;
  onOpenInTextTranslator: (payload: {
    sourceText: string;
    translatedText: string;
    sourceLang?: string;
  }) => void;
}

const MAX_SCAN_DIMENSION = 2048;
const PNG_KEEP_BYTES = 1.6 * 1024 * 1024;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          "Format gambar tidak dapat dibaca oleh browser. Gunakan PNG, JPG, WEBP, atau GIF."
        )
      );
    img.src = url;
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(blob);
  });
}

async function prepareImageForScan(file: File): Promise<PreparedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    const needsResize = naturalW > MAX_SCAN_DIMENSION || naturalH > MAX_SCAN_DIMENSION;
    const keepOriginalPng =
      file.type === "image/png" && file.size <= PNG_KEEP_BYTES && !needsResize;

    if (keepOriginalPng) {
      const base64Data = await blobToBase64(file);
      return {
        base64Data,
        mimeType: "image/png",
        previewUrl: objectUrl,
        width: naturalW,
        height: naturalH,
        fileName: file.name || "scan.png",
      };
    }

    const scale = needsResize
      ? Math.min(MAX_SCAN_DIMENSION / naturalW, MAX_SCAN_DIMENSION / naturalH)
      : 1;
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas browser tidak tersedia untuk memproses gambar.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (blob && blob.size > 3.2 * 1024 * 1024) {
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.78)
      );
    }
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) throw new Error("Gagal mengonversi gambar untuk dipindai.");

    const base64Data = await blobToBase64(blob);
    const previewUrl = URL.createObjectURL(blob);
    URL.revokeObjectURL(objectUrl);

    return {
      base64Data,
      mimeType: "image/jpeg",
      previewUrl,
      width: targetW,
      height: targetH,
      fileName: file.name || "scan.jpg",
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = "";

    const pushWordWithCharWrap = (word: string) => {
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
        return;
      }
      let chunk = "";
      for (const ch of word) {
        const next = chunk + ch;
        if (chunk && ctx.measureText(next).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      current = chunk;
    };

    for (const word of words) {
      if (!current) {
        pushWordWithCharWrap(word);
        continue;
      }
      const candidate = `${current} ${word}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        pushWordWithCharWrap(word);
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export default function ImageScanTranslator({
  sourceLang,
  targetLang,
  tone,
  onSourceLangChange,
  onTargetLangChange,
  onSwapLanguages,
  onSaveHistory,
  onOpenInTextTranslator,
}: ImageScanTranslatorProps) {
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [result, setResult] = useState<ImageScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [activeBlockIdx, setActiveBlockIdx] = useState<number | null>(null);
  const [showBlocksDetail, setShowBlocksDetail] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [scannedSignature, setScannedSignature] = useState("");
  const [imgRenderedSize, setImgRenderedSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const imgElRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = imgElRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setImgRenderedSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [image]);

  useEffect(() => {
    previewUrlRef.current = image?.previewUrl || null;
  }, [image]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      window.speechSynthesis?.cancel();
    };
  }, []);

  const runScan = useCallback(
    async (prepared: PreparedImage, src: string, tgt: string, selectedTone: ToneKey) => {
      setIsScanning(true);
      setErrorMsg("");
      setActiveBlockIdx(null);

      try {
        const res = await fetch("/api/translate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64Data: prepared.base64Data,
            mimeType: prepared.mimeType,
            sourceLang: resolveLanguageLabel(src),
            targetLang: resolveLanguageLabel(tgt),
            tone: selectedTone,
          }),
        });

        if (res.status === 413) {
          throw new Error(
            "Ukuran gambar terlalu besar untuk server ini. Coba ambil ulang dengan resolusi lebih kecil."
          );
        }

        let data: Partial<ImageScanResult> & { error?: string };
        try {
          data = (await res.json()) as Partial<ImageScanResult> & { error?: string };
        } catch {
          throw new Error("Respons scan gambar dari server tidak valid. Coba lagi sebentar.");
        }

        if (!res.ok) {
          throw new Error(data?.error || "Gagal memindai dan menerjemahkan gambar.");
        }

        setResult({
          detectedLanguage: String(data.detectedLanguage || ""),
          originalText: String(data.originalText || ""),
          translatedText: String(data.translatedText || ""),
          blocks: Array.isArray(data.blocks) ? data.blocks : [],
        });
        setScannedSignature(`${src}|${tgt}|${selectedTone}`);
        setShowOverlay(true);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Terjadi kesalahan saat memindai gambar."
        );
      } finally {
        setIsScanning(false);
      }
    },
    []
  );

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        setErrorMsg("Pilih file gambar (PNG, JPG, WEBP, atau GIF).");
        return;
      }

      setErrorMsg("");
      setResult(null);
      setIsScanning(true);

      try {
        const prepared = await prepareImageForScan(file);
        setImage((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return prepared;
        });
        await runScan(prepared, sourceLang, targetLang, tone);
      } catch (err) {
        setIsScanning(false);
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal membaca gambar yang dipilih."
        );
      }
    },
    [runScan, sourceLang, targetLang, tone]
  );

  // Paste screenshot directly via Ctrl+V / Cmd+V
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const pastedFile = items[i].getAsFile();
          if (pastedFile) {
            event.preventDefault();
            void handleFile(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFile]);

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSpeak = () => {
    if (!("speechSynthesis" in window) || !result?.translatedText.trim()) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(result.translatedText);
    const meta = findLanguageByCode(targetLang);
    utter.lang = meta?.speechCode || targetLang || "id-ID";
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleSave = () => {
    if (!result?.translatedText.trim()) return;
    onSaveHistory({
      id: `scan_${Date.now()}`,
      type: "translation",
      sourceLang,
      sourceLangName: result.detectedLanguage || resolveLanguageDisplay(sourceLang),
      targetLang,
      targetLangName: resolveLanguageDisplay(targetLang),
      tone,
      sourceText: result.originalText.trim() || `[Scan Gambar: ${image?.fileName || "gambar"}]`,
      translatedText: result.translatedText.trim(),
      createdAt: Date.now(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleDownloadAnnotatedImage = async () => {
    if (!image || !result) return;
    setIsExporting(true);
    try {
      const imgEl = await loadImage(image.previewUrl);
      const canvas = document.createElement("canvas");
      canvas.width = imgEl.naturalWidth || image.width;
      canvas.height = imgEl.naturalHeight || image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas tidak tersedia.");

      ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height);

      for (const block of result.blocks) {
        const [ymin, xmin, ymax, xmax] = block.box_2d;
        const x = (xmin / 1000) * canvas.width;
        const y = (ymin / 1000) * canvas.height;
        const w = Math.max(32, ((xmax - xmin) / 1000) * canvas.width);
        const h = Math.max(20, ((ymax - ymin) / 1000) * canvas.height);

        const padX = Math.max(5, Math.round(canvas.width * 0.006));
        const padY = Math.max(4, Math.round(canvas.height * 0.004));
        const usableW = Math.max(22, w - padX * 2);

        // Step down font size smoothly until ALL lines fit completely without clipping or squishing
        let fontSize = Math.max(8, Math.min(48, Math.round(h * 0.6)));
        let lines: string[] = [];

        while (fontSize >= 8) {
          ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
          lines = wrapCanvasText(ctx, block.translated, usableW);
          const totalTextH = lines.length * fontSize * 1.16;
          if (totalTextH <= h - padY * 2 || fontSize === 8) break;
          fontSize -= 1;
        }

        const lineHeight = fontSize * 1.18;
        const drawH = Math.max(h, lines.length * lineHeight + padY * 2);
        const drawY = Math.min(y, Math.max(0, canvas.height - drawH));
        const drawW = Math.min(w, Math.max(32, canvas.width - x));

        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
        ctx.strokeStyle = "rgba(29, 78, 216, 0.35)";
        ctx.lineWidth = Math.max(1.2, canvas.width * 0.0015);
        drawRoundedRect(ctx, x, drawY, drawW, drawH, Math.max(4, Math.round(fontSize * 0.35)));
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#0F172A";
        ctx.textBaseline = "middle";
        const startY = drawY + drawH / 2 - ((lines.length - 1) * lineHeight) / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, x + padX, startY + idx * lineHeight);
        });
        ctx.restore();
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error("Gagal membuat gambar hasil terjemahan.");

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `verbafile-scan-${targetLang}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengunduh gambar hasil terjemahan."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    setImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setResult(null);
    setErrorMsg("");
    setActiveBlockIdx(null);
    setScannedSignature("");
  };

  const currentSignature = `${sourceLang}|${targetLang}|${tone}`;
  const needsRescan = Boolean(image && result && !isScanning && scannedSignature !== currentSignature);
  const targetRtl = Boolean(findLanguageByCode(targetLang)?.rtl);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Shared Language Header Strip */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-slate-200">
        <div className="flex-1 min-w-0">
          <LanguagePicker
            id="scan-source-language-picker"
            label="Bahasa sumber gambar"
            value={sourceLang}
            onChange={onSourceLangChange}
            includeAuto
          />
        </div>

        <button
          type="button"
          onClick={onSwapLanguages}
          aria-label="Tukar bahasa sumber dan tujuan"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 transition-colors shrink-0"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </button>

        <div className="flex-1 min-w-0 flex justify-end sm:justify-start sm:pl-2">
          <LanguagePicker
            id="scan-target-language-picker"
            label="Bahasa tujuan gambar"
            value={targetLang}
            onChange={onTargetLangChange}
          />
        </div>
      </div>

      {/* Hidden inputs for file picker & rear camera capture on phones */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/*"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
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
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`p-8 sm:p-14 text-center transition-colors ${
            isDragging ? "bg-blue-50/70" : "bg-white"
          }`}
        >
          <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center mb-4">
            <ScanText className="w-7 h-7" />
          </div>
          <h2 className="text-lg sm:text-xl font-semibold text-slate-900">
            Scan & terjemahkan teks langsung dari foto
          </h2>
          <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Cocok untuk menu restoran, papan jalan, buku, atau screenshot. Ambil foto langsung dari kamera HP, pilih gambar, atau tempel dengan <kbd className="px-1.5 py-0.5 text-xs font-mono bg-slate-100 border border-slate-200 rounded">Ctrl+V</kbd>.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#1D4ED8] text-white hover:bg-blue-800 transition-colors shadow-xs"
            >
              <Camera className="w-4 h-4" />
              Ambil Foto
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-white text-slate-800 border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <Upload className="w-4 h-4" />
              Pilih Gambar
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-400">
            PNG, JPG, WEBP, GIF · Otomatis dioptimalkan agar cepat & aman di mobile maupun desktop
          </p>

          {errorMsg && (
            <div className="mt-5 max-w-md mx-auto text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-left">
              {errorMsg}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-slate-200">
          {/* Visual Overlay Canvas Pane */}
          <div className="lg:col-span-7 flex flex-col bg-slate-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-white">
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setShowOverlay(true)}
                  disabled={!result}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors disabled:opacity-40 ${
                    showOverlay ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <ScanText className="w-3.5 h-3.5" />
                  Overlay
                </button>
                <button
                  type="button"
                  onClick={() => setShowOverlay(false)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    !showOverlay ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Asli
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {needsRescan && (
                  <button
                    type="button"
                    onClick={() => void runScan(image, sourceLang, targetLang, tone)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-blue-800 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Pindai Ulang
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  title="Ambil foto baru"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kamera</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Ganti gambar"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ganti</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Hapus gambar"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 flex items-center justify-center p-4 sm:p-5 min-h-[280px]">
              <div className="relative inline-block max-w-full rounded-xl overflow-hidden shadow-sm border border-slate-200 bg-white">
                <img
                  ref={imgElRef}
                  src={image.previewUrl}
                  alt="Gambar yang dipindai"
                  onLoad={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (rect.width > 0 && rect.height > 0) {
                      setImgRenderedSize({ w: rect.width, h: rect.height });
                    }
                  }}
                  className="block max-h-[540px] w-auto max-w-full h-auto select-none"
                />

                {/* Scanning shimmer */}
                {isScanning && (
                  <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-white">
                    <Loader2 className="w-7 h-7 animate-spin" />
                    <span className="text-sm font-medium">Memindai & menerjemahkan gambar...</span>
                  </div>
                )}

                {/* Positioned full un-truncated translated overlays matching Google Scan */}
                {!isScanning &&
                  showOverlay &&
                  result?.blocks.map((block, idx) => {
                    const [ymin, xmin, ymax, xmax] = block.box_2d;
                    const padPctY = 0.5;
                    const padPctX = 0.4;
                    const topPct = Math.max(0, ymin / 10 - padPctY);
                    const leftPct = Math.max(0, xmin / 10 - padPctX);
                    const widthPct = Math.min(100 - leftPct, Math.max(4, (xmax - xmin) / 10 + padPctX * 2));
                    const heightPct = Math.min(100 - topPct, Math.max(2.6, (ymax - ymin) / 10 + padPctY * 2));
                    const isActive = activeBlockIdx === idx;

                    const boxHeightPx =
                      imgRenderedSize.h > 0
                        ? ((ymax - ymin) / 1000) * imgRenderedSize.h
                        : ((ymax - ymin) / 10) * 3.5;
                    const boxWidthPx =
                      imgRenderedSize.w > 0
                        ? ((xmax - xmin) / 1000) * imgRenderedSize.w
                        : ((xmax - xmin) / 10) * 6;

                    // Estimate largest font size that fits ALL characters inside the detected box area
                    const areaFactor = Math.sqrt(
                      Math.max(100, boxWidthPx * boxHeightPx * 0.92) /
                        Math.max(1, block.translated.length * 0.62)
                    );
                    const baseFontSize = Math.max(
                      8,
                      Math.min(19, Math.min(boxHeightPx * 0.72, areaFactor))
                    );
                    const activeFontSize = Math.max(12, Math.min(18, baseFontSize * 1.15));

                    return (
                      <button
                        key={`${idx}-${ymin}-${xmin}`}
                        type="button"
                        onClick={() => setActiveBlockIdx(isActive ? null : idx)}
                        title={block.original}
                        dir={targetRtl ? "rtl" : "ltr"}
                        style={{
                          top: `${topPct}%`,
                          left: `${leftPct}%`,
                          width: isActive ? "auto" : `${widthPct}%`,
                          minWidth: `${widthPct}%`,
                          maxWidth: isActive ? `${Math.max(widthPct, 94 - leftPct)}%` : undefined,
                          minHeight: `${heightPct}%`,
                          fontSize: `${(isActive ? activeFontSize : baseFontSize).toFixed(1)}px`,
                          lineHeight: 1.15,
                        }}
                        className={`absolute flex items-center justify-center text-center font-semibold px-1.5 py-0.5 rounded-[4px] whitespace-normal break-words transition-all cursor-pointer ${
                          isActive
                            ? "bg-[#1D4ED8] text-white ring-2 ring-white shadow-lg z-30"
                            : "bg-white text-slate-900 ring-1 ring-slate-300/80 shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:bg-blue-50 hover:ring-[#1D4ED8]/60 hover:z-20"
                        }`}
                      >
                        <span className="w-full whitespace-normal break-words">
                          {block.translated}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Bottom bar on image pane */}
            {result && result.blocks.length > 0 && (
              <div className="px-4 py-2.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  {result.detectedLanguage
                    ? `Bahasa terdeteksi: ${result.detectedLanguage} · `
                    : ""}
                  {result.blocks.length} area teks terdeteksi
                </span>
                <button
                  type="button"
                  onClick={() => void handleDownloadAnnotatedImage()}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 font-medium text-[#1D4ED8] hover:text-blue-800 disabled:opacity-50"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Unduh Gambar Hasil
                </button>
              </div>
            )}
          </div>

          {/* Extracted Text & Per-Block Result Pane */}
          <div className="lg:col-span-5 flex flex-col max-h-[640px] border-t lg:border-t-0 border-slate-200">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-white">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Hasil Terjemahan
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleCopy("all", result?.translatedText || "")}
                  disabled={!result?.translatedText}
                  className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md disabled:opacity-35"
                >
                  {copiedKey === "all" ? (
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
                  onClick={handleSpeak}
                  disabled={!result?.translatedText}
                  aria-label="Dengarkan hasil terjemahan"
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-35"
                >
                  {speaking ? (
                    <Square className="w-3 h-3 fill-current text-[#1D4ED8]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!result?.translatedText}
                  aria-label="Simpan hasil scan ke riwayat"
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-35"
                >
                  {savedNotice ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {errorMsg && (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                  {errorMsg}
                </div>
              )}

              {isScanning ? (
                <div className="space-y-3 py-4">
                  <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse" />
                  <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                  <div className="h-4 bg-slate-100 rounded w-5/6 animate-pulse" />
                </div>
              ) : result ? (
                !result.translatedText && !result.originalText ? (
                  <div className="text-sm text-slate-500 py-8 text-center">
                    Tidak ditemukan teks yang terbaca pada gambar ini. Coba gunakan foto yang lebih terang dan fokus.
                  </div>
                ) : (
                  <>
                    <div
                      dir={targetRtl ? "rtl" : "ltr"}
                      className="text-sm sm:text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap break-words bg-slate-50 border border-slate-200/80 rounded-xl p-3.5"
                    >
                      {result.translatedText}
                    </div>

                    {result.blocks.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowBlocksDetail((prev) => !prev)}
                          className="text-xs font-medium text-slate-500 hover:text-[#1D4ED8] transition-colors"
                        >
                          {showBlocksDetail
                            ? `Sembunyikan rincian per bagian (${result.blocks.length})`
                            : `Lihat rincian per bagian (${result.blocks.length})`}
                        </button>
                        {showBlocksDetail && (
                        <div className="mt-2 space-y-2">
                          {result.blocks.map((block, idx) => {
                            const isActive = activeBlockIdx === idx;
                            return (
                              <div
                                key={`row-${idx}`}
                                onClick={() => setActiveBlockIdx(isActive ? null : idx)}
                                className={`group rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                                  isActive
                                    ? "border-[#1D4ED8] bg-blue-50/60"
                                    : "border-slate-200 hover:border-slate-300 bg-white"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs text-slate-500 break-words">
                                      {block.original}
                                    </p>
                                    <p
                                      dir={targetRtl ? "rtl" : "ltr"}
                                      className="text-sm font-medium text-slate-900 mt-0.5 break-words"
                                    >
                                      {block.translated}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleCopy(`blk-${idx}`, block.translated);
                                    }}
                                    aria-label="Salin terjemahan bagian ini"
                                    className="p-1 text-slate-400 hover:text-slate-900 rounded shrink-0"
                                  >
                                    {copiedKey === `blk-${idx}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        )}
                      </div>
                    )}
                  </>
                )
              ) : null}
            </div>

            {result?.translatedText && (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/60">
                <button
                  type="button"
                  onClick={() =>
                    onOpenInTextTranslator({
                      sourceText: result.originalText,
                      translatedText: result.translatedText,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#1D4ED8] bg-white border border-slate-200 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  Lanjutkan di Penerjemah Teks
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
