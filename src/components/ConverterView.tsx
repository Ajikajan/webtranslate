import { useState, useMemo, useRef, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Upload,
  Search,
  X,
  Download,
  Loader2,
  Check,
  Archive,
  FileText,
  Image as ImageIcon,
  Table2,
  FolderArchive,
  Layers,
  Copy,
} from "lucide-react";
import {
  CONVERTER_CATEGORIES,
  CONVERTER_TOOLS,
  findToolById,
  type ConverterCategory,
  type ConverterTool,
} from "../data/converterCatalog";
import {
  bundleOutputsAsZip,
  runConversion,
  type ConversionOptions,
  type ConversionOutputFile,
} from "../utils/converters/engine";
import { formatBytes } from "../utils/converters/textData";
import type { ConversionHistoryItem } from "../utils/history";

interface ConverterViewProps {
  mode: "all" | "pdf";
  selectedToolId: string | null;
  onSelectTool: (toolId: string | null) => void;
  onSaveHistory: (item: ConversionHistoryItem) => void;
}

function getCategoryIcon(category: ConverterTool["category"]) {
  switch (category) {
    case "dokumen":
      return FileText;
    case "pdf":
      return Layers;
    case "gambar":
      return ImageIcon;
    case "data":
      return Table2;
    case "arsip":
      return FolderArchive;
  }
}

export default function ConverterView({
  mode,
  selectedToolId,
  onSelectTool,
  onSaveHistory,
}: ConverterViewProps) {
  const [category, setCategory] = useState<ConverterCategory>(mode === "pdf" ? "pdf" : "semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [outputs, setOutputs] = useState<ConversionOutputFile[]>([]);
  const [copiedPreview, setCopiedPreview] = useState(false);

  // Tool options state
  const [targetFormat, setTargetFormat] = useState("");
  const [quality, setQuality] = useState(0.96);
  const [scale, setScale] = useState(2);
  const [maxWidth, setMaxWidth] = useState(1280);
  const [pageRange, setPageRange] = useState("all");
  const [rotation, setRotation] = useState(90);
  const [watermarkText, setWatermarkText] = useState("RAHASIA");
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.22);
  const [pageNumberPosition, setPageNumberPosition] = useState<"left" | "center" | "right">("center");
  const [pdfToWordMode, setPdfToWordMode] = useState<"exact" | "editable" | "ocr">("exact");
  const [compressLevel, setCompressLevel] = useState<"printer" | "ebook" | "screen">("ebook");
  const [pdfPageSize, setPdfPageSize] = useState<"a4" | "letter" | "fit">("a4");
  const [csvDelimiter, setCsvDelimiter] = useState("");
  const [textInput, setTextInput] = useState("");
  const [qrColor, setQrColor] = useState("#0F172A");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const activeTool = useMemo(
    () => (selectedToolId ? findToolById(selectedToolId) || null : null),
    [selectedToolId]
  );

  // Sync category tab when top nav switches between Konverter File and Alat PDF
  useEffect(() => {
    if (!selectedToolId) {
      setCategory(mode === "pdf" ? "pdf" : "semua");
    }
  }, [mode, selectedToolId]);

  // Reset workspace state when changing active tool
  useEffect(() => {
    outputs.forEach((o) => {
      URL.revokeObjectURL(o.url);
      if (o.previewImageUrl) URL.revokeObjectURL(o.previewImageUrl);
    });
    setFiles([]);
    setOutputs([]);
    setErrorMsg("");
    setProgressLabel("");
    setProgressPct(0);
    setTargetFormat(activeTool?.outputTargets?.[0]?.value || "");
    setPdfToWordMode("exact");
    setCompressLevel("ebook");
    setPdfPageSize(activeTool?.id === "image-to-pdf" ? "fit" : "a4");
    setPageRange("all");
    if (activeTool?.id === "text-to-qr") {
      setTextInput("https://verbafile.app");
    } else {
      setTextInput("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedToolId]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CONVERTER_TOOLS.filter((tool) => {
      if (category === "pdf") {
        if (!tool.isPdfSuite && tool.category !== "pdf") return false;
      } else if (category !== "semua" && tool.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.shortFrom.toLowerCase().includes(q) ||
        tool.shortTo.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    if (!arr.length || !activeTool) return;
    setErrorMsg("");
    setOutputs([]);
    if (activeTool.multiple) {
      setFiles((prev) => [...prev, ...arr]);
    } else {
      setFiles([arr[0]]);
    }
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    setFiles((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleConvert = async () => {
    if (!activeTool) return;
    setErrorMsg("");
    setOutputs([]);
    setIsConverting(true);
    setProgressPct(10);
    setProgressLabel("Menyiapkan proses...");

    const opts: ConversionOptions = {
      targetFormat,
      quality,
      scale,
      maxWidth,
      pageRange,
      rotation,
      watermarkText,
      watermarkOpacity,
      pageNumberPosition,
      pdfToWordMode,
      compressLevel,
      pdfPageSize,
      csvDelimiter,
      textInput,
      qrColor,
    };

    try {
      const results = await runConversion(activeTool.id, files, opts, (label, pct) => {
        setProgressLabel(label);
        setProgressPct(pct);
      });
      setOutputs(results);
      setProgressPct(100);
      setProgressLabel("Konversi selesai");
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 80);

      const totalIn = files.reduce((acc, f) => acc + f.size, 0) || textInput.length;
      const totalOut = results.reduce((acc, r) => acc + r.size, 0);

      onSaveHistory({
        id: `cv_${Date.now()}`,
        type: "conversion",
        toolId: activeTool.id,
        toolName: activeTool.title,
        inputNames: files.length > 0 ? files.map((f) => f.name) : ["Teks Input"],
        outputName: results.length === 1 ? results[0].name : `${results.length} file hasil`,
        inputSize: totalIn,
        outputSize: totalOut,
        createdAt: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan saat mengonversi file.");
    } finally {
      setIsConverting(false);
    }
  };

  const triggerDownload = (url: string, name: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadAllZip = async () => {
    if (outputs.length === 0) return;
    const blob = await bundleOutputsAsZip(outputs, `${activeTool?.id || "verbafile"}-hasil.zip`);
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${activeTool?.id || "verbafile"}-hasil.zip`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const canConvert = activeTool
    ? activeTool.requiresTextInput
      ? textInput.trim().length > 0
      : activeTool.id === "md-to-doc"
      ? files.length > 0 || textInput.trim().length > 0
      : activeTool.id === "pdf-merge"
      ? files.length >= 2
      : files.length > 0
    : false;

  const totalInputSize = files.reduce((sum, f) => sum + f.size, 0);
  const totalOutputSize = outputs.reduce((sum, o) => sum + o.size, 0);

  // Active Tool Workspace
  if (activeTool) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-16">
        <button
          type="button"
          onClick={() => onSelectTool(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Semua alat konversi
        </button>

        <div className="mb-7">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 mb-1.5">
            <span>{activeTool.shortFrom}</span>
            <ArrowRight className="w-3 h-3 text-slate-400" />
            <span className="text-[#1D4ED8] font-semibold">
              {targetFormat ? targetFormat.toUpperCase() : activeTool.shortTo}
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {activeTool.title}
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
            {activeTool.description}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          {/* Input Zone */}
          <div className="p-5 sm:p-7">
            {activeTool.requiresTextInput ? (
              <div>
                <label
                  htmlFor="converter-text-input"
                  className="block text-sm font-semibold text-slate-900 mb-2"
                >
                  Masukkan URL atau teks
                </label>
                <textarea
                  id="converter-text-input"
                  rows={4}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="https://contoh-situs.id atau teks pesan apa saja..."
                  className="w-full p-4 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>
            ) : (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
                  }}
                  className={`border border-dashed rounded-xl px-6 text-center transition-colors ${
                    files.length > 0 ? "py-5" : "py-10"
                  } ${
                    isDragging
                      ? "border-[#1D4ED8] bg-blue-50/60"
                      : "border-slate-300 bg-slate-50/60 hover:bg-slate-50"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={activeTool.accept}
                    multiple={activeTool.multiple}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  {files.length === 0 && <Upload className="w-7 h-7 text-slate-400 mx-auto mb-3" />}
                  <p className="text-sm font-semibold text-slate-900">
                    {files.length > 0
                      ? activeTool.multiple
                        ? "Tambahkan file lain atau tarik ke sini"
                        : "Ganti file atau tarik file baru ke sini"
                      : "Tarik & lepas file di sini, atau pilih dari perangkat"}
                  </p>
                  {files.length === 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      {activeTool.multiple
                        ? "Mendukung banyak file sekaligus"
                        : "Satu file per proses konversi"}{" "}
                      · Format: {activeTool.shortFrom} · Mendukung file besar (&gt;1 MB) tanpa mengubah isi
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`${files.length > 0 ? "mt-2.5" : "mt-4"} px-4 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-900 hover:bg-slate-100 transition-colors`}
                  >
                    {files.length > 0 ? (activeTool.multiple ? "Tambah File" : "Ganti File") : "Pilih File"}
                  </button>
                </div>

                {activeTool.id === "md-to-doc" && files.length === 0 && (
                  <div className="mt-5">
                    <label
                      htmlFor="md-direct-input"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Atau tempel teks Markdown langsung (pisahkan slide dengan <code className="font-mono">---</code>)
                    </label>
                    <textarea
                      id="md-direct-input"
                      rows={5}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder={"# Judul Presentasi\nPoin pertama\n---\n# Bagian Berikutnya\nPoin kedua"}
                      className="w-full p-3.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    />
                  </div>
                )}

                {files.length > 0 && (
                  <div className="mt-5 divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {files.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {file.name}
                          </p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {formatBytes(file.size)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {activeTool.multiple && files.length > 1 && (
                            <>
                              <button
                                type="button"
                                aria-label={`Naikkan urutan ${file.name}`}
                                disabled={idx === 0}
                                onClick={() => moveFile(idx, -1)}
                                className="p-1.5 text-slate-400 hover:text-slate-900 disabled:opacity-25"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Turunkan urutan ${file.name}`}
                                disabled={idx === files.length - 1}
                                onClick={() => moveFile(idx, 1)}
                                className="p-1.5 text-slate-400 hover:text-slate-900 disabled:opacity-25"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            aria-label={`Hapus file ${file.name}`}
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Dynamic Tool Options */}
            {(activeTool.outputTargets || activeTool.options) && (
              <div className="mt-6 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeTool.outputTargets && (
                  <div>
                    <label
                      htmlFor="opt-target-format"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Format Output
                    </label>
                    <select
                      id="opt-target-format"
                      value={targetFormat}
                      onChange={(e) => setTargetFormat(e.target.value)}
                      className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      {activeTool.outputTargets.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeTool.options?.quality && (
                  <div>
                    <label
                      htmlFor="opt-quality"
                      className="flex items-center justify-between text-xs font-medium text-slate-600 mb-1.5"
                    >
                      <span>Kualitas</span>
                      <span className="font-mono tabular-nums">{Math.round(quality * 100)}%</span>
                    </label>
                    <input
                      id="opt-quality"
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="w-full accent-[#1D4ED8] mt-2"
                    />
                  </div>
                )}

                {activeTool.options?.scale && (
                  <div>
                    <label
                      htmlFor="opt-scale"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Resolusi Render
                    </label>
                    <select
                      id="opt-scale"
                      value={scale}
                      onChange={(e) => setScale(Number(e.target.value))}
                      className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value={1}>Standar (1×)</option>
                      <option value={1.5}>Jelas (1.5×)</option>
                      <option value={2}>Tajam (2×)</option>
                      <option value={3}>Ultra HD (3×)</option>
                    </select>
                  </div>
                )}

                {activeTool.options?.maxWidth && (
                  <div>
                    <label
                      htmlFor="opt-max-width"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Lebar Maksimal (px)
                    </label>
                    <input
                      id="opt-max-width"
                      type="number"
                      min={100}
                      max={6000}
                      step={50}
                      value={maxWidth}
                      onChange={(e) => setMaxWidth(Math.max(100, Number(e.target.value) || 1280))}
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    />
                  </div>
                )}

                {activeTool.options?.pageRange && (
                  <div>
                    <label
                      htmlFor="opt-page-range"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Rentang Halaman (mis. 1-3, 5)
                    </label>
                    <input
                      id="opt-page-range"
                      type="text"
                      value={pageRange}
                      onChange={(e) => setPageRange(e.target.value)}
                      placeholder="all atau 1-3, 5"
                      className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    />
                  </div>
                )}

                {activeTool.options?.rotation && (
                  <div>
                    <label
                      htmlFor="opt-rotation"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Sudut Putar
                    </label>
                    <select
                      id="opt-rotation"
                      value={rotation}
                      onChange={(e) => setRotation(Number(e.target.value))}
                      className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value={90}>90° Searah Jarum Jam</option>
                      <option value={180}>180° Terbalik</option>
                      <option value={270}>270° Berlawanan Arah</option>
                    </select>
                  </div>
                )}

                {activeTool.options?.watermark && (
                  <>
                    <div>
                      <label
                        htmlFor="opt-wm-text"
                        className="block text-xs font-medium text-slate-600 mb-1.5"
                      >
                        Teks Watermark
                      </label>
                      <input
                        id="opt-wm-text"
                        type="text"
                        value={watermarkText}
                        onChange={(e) => setWatermarkText(e.target.value)}
                        className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="opt-wm-opacity"
                        className="flex items-center justify-between text-xs font-medium text-slate-600 mb-1.5"
                      >
                        <span>Transparansi</span>
                        <span className="font-mono tabular-nums">{Math.round(watermarkOpacity * 100)}%</span>
                      </label>
                      <input
                        id="opt-wm-opacity"
                        type="range"
                        min={0.08}
                        max={0.75}
                        step={0.02}
                        value={watermarkOpacity}
                        onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                        className="w-full accent-[#1D4ED8] mt-2"
                      />
                    </div>
                  </>
                )}

                {activeTool.options?.pageNumbers && (
                  <div>
                    <label
                      htmlFor="opt-page-pos"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Posisi Nomor Halaman
                    </label>
                    <select
                      id="opt-page-pos"
                      value={pageNumberPosition}
                      onChange={(e) => setPageNumberPosition(e.target.value as "left" | "center" | "right")}
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value="left">Bawah Kiri</option>
                      <option value="center">Bawah Tengah</option>
                      <option value="right">Bawah Kanan</option>
                    </select>
                  </div>
                )}

                {activeTool.options?.pdfPageSize && (
                  <div>
                    <label
                      htmlFor="opt-page-size"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Ukuran Halaman
                    </label>
                    <select
                      id="opt-page-size"
                      value={pdfPageSize}
                      onChange={(e) => setPdfPageSize(e.target.value as "a4" | "letter" | "fit")}
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value="a4">A4</option>
                      <option value="letter">Letter</option>
                      {activeTool.id === "image-to-pdf" && <option value="fit">Sesuaikan Ukuran Gambar</option>}
                    </select>
                  </div>
                )}

                {activeTool.options?.csvDelimiter && (
                  <div>
                    <label
                      htmlFor="opt-delimiter"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Pemisah Kolom CSV
                    </label>
                    <select
                      id="opt-delimiter"
                      value={csvDelimiter}
                      onChange={(e) => setCsvDelimiter(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value="">Deteksi Otomatis</option>
                      <option value=",">Koma (,)</option>
                      <option value=";">Titik Koma (;)</option>
                      <option value="&#9;">Tab</option>
                      <option value="|">Pipa (|)</option>
                    </select>
                  </div>
                )}

                {activeTool.options?.qrColor && (
                  <div>
                    <label
                      htmlFor="opt-qr-color"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Warna Kode QR
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="opt-qr-color"
                        type="color"
                        value={qrColor}
                        onChange={(e) => setQrColor(e.target.value)}
                        className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5"
                      />
                      <span className="text-xs font-mono text-slate-600 uppercase">{qrColor}</span>
                    </div>
                  </div>
                )}

                {activeTool.options?.pdfToWordMode && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="opt-pdf-word-mode"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Mode Tata Letak PDF ke Word
                    </label>
                    <select
                      id="opt-pdf-word-mode"
                      value={pdfToWordMode}
                      onChange={(e) => setPdfToWordMode(e.target.value as "exact" | "editable" | "ocr")}
                      className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value="exact">Identik 100% Visual (sama persis dengan halaman PDF asli)</option>
                      <option value="editable">Editable Tata Letak Asli (teks, tebal/miring, tabel, bisa diedit)</option>
                      <option value="ocr">OCR Cerdas (ekstrak teks & tabel dari PDF hasil scan)</option>
                    </select>
                  </div>
                )}

                {activeTool.options?.compressLevel && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="opt-compress-level"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Tingkat Kompresi (Teks & Vektor Tetap Tajam)
                    </label>
                    <select
                      id="opt-compress-level"
                      value={compressLevel}
                      onChange={(e) => setCompressLevel(e.target.value as "printer" | "ebook" | "screen")}
                      className="w-full h-10 pl-3 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    >
                      <option value="printer">Kualitas Cetak Tinggi (pengurangan ukuran sedang)</option>
                      <option value="ebook">Seimbang / Rekomendasi (kualitas tajam & hemat)</option>
                      <option value="screen">Ukuran Paling Kecil (optimal untuk kirim chat/email)</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Action & Progress Row */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-500">
                {activeTool.id === "pdf-merge" && files.length < 2
                  ? "Tambahkan minimal 2 file PDF untuk mulai menggabungkan."
                  : "Proses berlangsung cepat langsung dari ruang kerja ini."}
              </div>

              <button
                type="button"
                disabled={!canConvert || isConverting}
                onClick={handleConvert}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {isConverting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  <>
                    Konversi Sekarang
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            {isConverting && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                  <span>{progressLabel}</span>
                  <span className="font-mono tabular-nums">{Math.round(progressPct)}%</span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1D4ED8] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Output Results */}
          {outputs.length > 0 && (
            <div ref={resultsRef} className="border-t border-slate-200 bg-slate-50/70 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Hasil Konversi Siap Diunduh
                  </h2>
                  <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                    {outputs.length} file · Total {formatBytes(totalOutputSize)}
                    {totalInputSize > 0 && totalOutputSize > 0 && (
                      <>
                        {" "}
                        (asal {formatBytes(totalInputSize)}
                        {totalOutputSize < totalInputSize
                          ? `, hemat ${Math.round((1 - totalOutputSize / totalInputSize) * 100)}%`
                          : ""}
                        )
                      </>
                    )}
                  </p>
                </div>

                {outputs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadAllZip}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Unduh Semua (ZIP)
                  </button>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {outputs.map((out, idx) => (
                  <div key={`${out.name}-${idx}`} className="p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {out.previewImageUrl && (
                          <img
                            src={out.previewImageUrl}
                            alt={`Pratinjau ${out.name}`}
                            className="w-12 h-12 rounded-md object-cover border border-slate-200 shrink-0 bg-white"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {out.name}
                          </p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {formatBytes(out.size)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => triggerDownload(out.url, out.name)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    </div>

                    {out.previewText && (
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 relative">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-medium text-slate-500">Pratinjau teks</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(out.previewText || "");
                                setCopiedPreview(true);
                                setTimeout(() => setCopiedPreview(false), 1600);
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                          >
                            {copiedPreview ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Salin cuplikan
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                          {out.previewText}
                        </pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Catalog View
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7">
        <div className="max-w-2xl">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900"
            style={{ textWrap: "balance" }}
          >
            {mode === "pdf"
              ? "Alat PDF lengkap dalam satu tempat"
              : "Konverter file modern untuk semua format"}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            {mode === "pdf"
              ? "Ubah PDF ke Word dan sebaliknya, gabung, pisah, kompres, putar, tambah watermark, hingga OCR dokumen scan."
              : "Konversi PDF, Word, Excel, PowerPoint, gambar, kode data, dan arsip ZIP langsung dari browser tanpa ribet."}
          </p>
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari alat (mis. pdf, word, jpg)..."
            aria-label="Cari alat konversi"
            className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Hapus pencarian alat"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div
        role="tablist"
        aria-label="Kategori alat konversi"
        className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full mb-7"
      >
        {CONVERTER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            onClick={() => setCategory(cat.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              category === cat.id
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Tools Grid */}
      {filteredTools.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center">
          <p className="text-base font-semibold text-slate-900">
            Alat tidak ditemukan
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Coba kata kunci lain seperti PDF, Word, Excel, Gambar, atau ZIP.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTools.map((tool) => {
            const Icon = getCategoryIcon(tool.category);
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className="group text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/45 hover:bg-slate-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 transition-colors flex flex-col justify-between min-h-[152px]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-mono text-slate-500">
                      {tool.shortFrom} → {tool.shortTo}
                    </span>
                    <Icon className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] transition-colors shrink-0" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 group-hover:text-[#1D4ED8] transition-colors">
                    {tool.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed line-clamp-2">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-medium text-slate-500 group-hover:text-[#1D4ED8] transition-colors">
                  <span>Buka alat</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
