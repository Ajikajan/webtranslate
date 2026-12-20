export type ConverterCategory = "semua" | "dokumen" | "pdf" | "gambar" | "data" | "arsip";

export interface ConverterTool {
  id: string;
  title: string;
  shortFrom: string;
  shortTo: string;
  description: string;
  category: Exclude<ConverterCategory, "semua">;
  accept: string;
  multiple?: boolean;
  requiresTextInput?: boolean;
  isPdfSuite?: boolean;
  outputTargets?: Array<{ value: string; label: string }>;
  options?: {
    quality?: boolean;
    scale?: boolean;
    maxWidth?: boolean;
    pageRange?: boolean;
    rotation?: boolean;
    watermark?: boolean;
    pageNumbers?: boolean;
    pdfToWordMode?: boolean;
    compressLevel?: boolean;
    pdfPageSize?: boolean;
    csvDelimiter?: boolean;
    qrColor?: boolean;
  };
  popular?: boolean;
}

export const CONVERTER_CATEGORIES: Array<{ id: ConverterCategory; label: string }> = [
  { id: "semua", label: "Semua Alat" },
  { id: "dokumen", label: "Dokumen" },
  { id: "pdf", label: "Alat PDF" },
  { id: "gambar", label: "Gambar & QR" },
  { id: "data", label: "Data & Excel" },
  { id: "arsip", label: "Arsip ZIP" },
];

export const CONVERTER_TOOLS: ConverterTool[] = [
  // Dokumen & PDF Core
  {
    id: "pdf-to-word",
    title: "PDF ke Word",
    shortFrom: "PDF",
    shortTo: "DOCX",
    description: "Ubah PDF menjadi Word (.docx) dengan pilihan tata letak identik 100%, editable (tabel & gaya), atau OCR scan.",
    category: "dokumen",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { pdfToWordMode: true },
    popular: true,
  },
  {
    id: "word-to-pdf",
    title: "Word ke PDF",
    shortFrom: "DOCX",
    shortTo: "PDF",
    description: "Ubah Word (.docx) ke PDF sambil mempertahankan font, warna, tabel, gambar, margin, serta header/footer asli.",
    category: "dokumen",
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    isPdfSuite: true,
    popular: true,
  },
  {
    id: "word-to-other",
    title: "Word ke HTML / MD / TXT",
    shortFrom: "DOCX",
    shortTo: "MULTI",
    description: "Konversi dokumen Word ke kode HTML lengkap (dengan tabel & gambar), Markdown, atau teks polos.",
    category: "dokumen",
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    outputTargets: [
      { value: "html", label: "HTML (.html)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "txt", label: "Teks Polos (.txt)" },
    ],
  },
  {
    id: "pdf-to-text",
    title: "PDF ke Teks / MD / HTML",
    shortFrom: "PDF",
    shortTo: "MULTI",
    description: "Ambil seluruh teks dari PDF menjadi TXT, Markdown, atau HTML tanpa memotong halaman.",
    category: "dokumen",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    outputTargets: [
      { value: "txt", label: "Teks Polos (.txt)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "html", label: "HTML (.html)" },
    ],
  },
  {
    id: "pdf-to-pptx",
    title: "PDF ke PowerPoint",
    shortFrom: "PDF",
    shortTo: "PPTX",
    description: "Ubah setiap halaman PDF menjadi slide presentasi PowerPoint (.pptx) presisi tinggi sesuai rasio halaman asli.",
    category: "dokumen",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { scale: true },
    popular: true,
  },
  {
    id: "md-to-doc",
    title: "Markdown ke Word / PDF / HTML / PPTX",
    shortFrom: "MD",
    shortTo: "MULTI",
    description: "Konversi Markdown lengkap (judul, tabel, bold, kode, daftar) menjadi Word, PDF, HTML, atau slide PowerPoint.",
    category: "dokumen",
    accept: ".md,.markdown,.txt,text/markdown,text/plain",
    outputTargets: [
      { value: "docx", label: "Word (.docx)" },
      { value: "pdf", label: "PDF (.pdf)" },
      { value: "html", label: "HTML (.html)" },
      { value: "pptx", label: "PowerPoint (.pptx)" },
    ],
    options: { pdfPageSize: true },
  },
  {
    id: "html-to-doc",
    title: "HTML ke PDF / Word / MD / TXT",
    shortFrom: "HTML",
    shortTo: "MULTI",
    description: "Ubah file HTML menjadi PDF atau Word (.docx) dengan mempertahankan tabel, gaya, warna, gambar, dan tautan.",
    category: "dokumen",
    accept: ".html,.htm,text/html",
    outputTargets: [
      { value: "pdf", label: "PDF (.pdf)" },
      { value: "docx", label: "Word (.docx)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "txt", label: "Teks Polos (.txt)" },
    ],
    options: { pdfPageSize: true },
  },

  // Alat PDF Lanjutan
  {
    id: "pdf-merge",
    title: "Gabung PDF",
    shortFrom: "PDF+",
    shortTo: "PDF",
    description: "Gabungkan beberapa file PDF sekaligus secara biner murni tanpa mengubah isi atau kualitas halaman.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    multiple: true,
    isPdfSuite: true,
    popular: true,
  },
  {
    id: "pdf-split",
    title: "Pisah PDF",
    shortFrom: "PDF",
    shortTo: "ZIP/PDF",
    description: "Ambil rentang halaman tertentu (mis. 1-3, 5) atau pecah semua halaman menjadi arsip ZIP tanpa mengubah isi.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    outputTargets: [
      { value: "single", label: "Satu PDF Pilihan" },
      { value: "burst", label: "Pecah per Halaman (ZIP)" },
    ],
    options: { pageRange: true },
    popular: true,
  },
  {
    id: "pdf-compress",
    title: "Kompres PDF",
    shortFrom: "PDF",
    shortTo: "PDF",
    description: "Perkecil ukuran PDF sambil tetap menjaga teks dapat diseleksi, font tajam, vektor, dan tautan asli.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { compressLevel: true },
    popular: true,
  },
  {
    id: "pdf-to-image",
    title: "PDF ke Gambar",
    shortFrom: "PDF",
    shortTo: "PNG/JPG",
    description: "Render setiap halaman PDF menjadi gambar tajam PNG, JPG, atau WEBP sesuai resolusi asli.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    outputTargets: [
      { value: "png", label: "PNG (.png)" },
      { value: "jpg", label: "JPG (.jpg)" },
      { value: "webp", label: "WEBP (.webp)" },
    ],
    options: { scale: true, quality: true, pageRange: true },
  },
  {
    id: "image-to-pdf",
    title: "Gambar ke PDF",
    shortFrom: "IMG+",
    shortTo: "PDF",
    description: "Satukan satu atau banyak gambar menjadi PDF dengan kualitas dan ukuran asli terjaga penuh.",
    category: "pdf",
    accept: "image/png,image/jpeg,image/webp,image/gif",
    multiple: true,
    isPdfSuite: true,
    options: { pdfPageSize: true },
    popular: true,
  },
  {
    id: "pdf-rotate",
    title: "Putar Halaman PDF",
    shortFrom: "PDF",
    shortTo: "PDF",
    description: "Putar halaman PDF 90°, 180°, atau 270° pada seluruh atau sebagian halaman.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { rotation: true, pageRange: true },
  },
  {
    id: "pdf-watermark",
    title: "Watermark PDF",
    shortFrom: "PDF",
    shortTo: "PDF",
    description: "Tambahkan teks watermark diagonal transparan pada setiap halaman dokumen PDF.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { watermark: true },
  },
  {
    id: "pdf-page-numbers",
    title: "Nomor Halaman PDF",
    shortFrom: "PDF",
    shortTo: "PDF",
    description: "Sisipkan nomor halaman otomatis di bagian bawah setiap lembar dokumen PDF.",
    category: "pdf",
    accept: ".pdf,application/pdf",
    isPdfSuite: true,
    options: { pageNumbers: true },
  },
  {
    id: "ocr-extract",
    title: "OCR Gambar / PDF Scan",
    shortFrom: "SCAN",
    shortTo: "TXT/DOCX",
    description: "Ekstrak teks dari foto dokumen, struk, tangkapan layar, atau PDF hasil scan menjadi file editable.",
    category: "pdf",
    accept: "image/png,image/jpeg,image/webp,application/pdf,.pdf",
    isPdfSuite: true,
    outputTargets: [
      { value: "docx", label: "Word (.docx)" },
      { value: "txt", label: "Teks Polos (.txt)" },
      { value: "md", label: "Markdown (.md)" },
      { value: "pdf", label: "PDF Teks (.pdf)" },
    ],
    popular: true,
  },

  // Gambar & Desain
  {
    id: "image-convert",
    title: "Konverter Format Gambar",
    shortFrom: "IMG",
    shortTo: "MULTI",
    description: "Konversi batch JPG, PNG, WEBP, atau BMP dengan pengaturan kualitas dan unduhan ZIP.",
    category: "gambar",
    accept: "image/*",
    multiple: true,
    outputTargets: [
      { value: "webp", label: "WEBP (.webp)" },
      { value: "png", label: "PNG (.png)" },
      { value: "jpg", label: "JPG (.jpg)" },
    ],
    options: { quality: true },
    popular: true,
  },
  {
    id: "image-resize",
    title: "Kompres & Ubah Ukuran Gambar",
    shortFrom: "IMG",
    shortTo: "IMG",
    description: "Perkecil resolusi dan ukuran byte foto atau banner sambil menjaga ketajaman visual.",
    category: "gambar",
    accept: "image/png,image/jpeg,image/webp",
    multiple: true,
    outputTargets: [
      { value: "webp", label: "WEBP (Paling Hemat)" },
      { value: "jpg", label: "JPG (.jpg)" },
      { value: "png", label: "PNG (.png)" },
    ],
    options: { maxWidth: true, quality: true },
  },
  {
    id: "svg-to-raster",
    title: "SVG ke PNG / JPG / WEBP",
    shortFrom: "SVG",
    shortTo: "PNG/JPG",
    description: "Rasterisasi file vektor SVG ke gambar resolusi tinggi (1×, 2×, 3×, atau 4×).",
    category: "gambar",
    accept: ".svg,image/svg+xml",
    outputTargets: [
      { value: "png", label: "PNG Transparan" },
      { value: "webp", label: "WEBP (.webp)" },
      { value: "jpg", label: "JPG (.jpg)" },
    ],
    options: { scale: true, quality: true },
  },
  {
    id: "text-to-qr",
    title: "Teks / URL ke QR Code",
    shortFrom: "URL",
    shortTo: "PNG/SVG",
    description: "Buat kode QR tajam dari tautan website, kontak, atau teks bebas siap unduh.",
    category: "gambar",
    accept: "",
    requiresTextInput: true,
    outputTargets: [
      { value: "png", label: "PNG Resolusi Tinggi" },
      { value: "svg", label: "SVG Vektor" },
    ],
    options: { qrColor: true },
  },

  // Data & Spreadsheet
  {
    id: "excel-to-other",
    title: "Excel ke CSV / JSON / HTML / PDF / Word",
    shortFrom: "XLSX",
    shortTo: "MULTI",
    description: "Ubah seluruh sheet Excel (.xlsx, .xls) tanpa memotong baris/kolom ke CSV (ZIP jika banyak sheet), JSON, HTML, MD, PDF, atau Word.",
    category: "data",
    accept: ".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel",
    outputTargets: [
      { value: "csv", label: "CSV (.csv)" },
      { value: "json", label: "JSON (.json)" },
      { value: "html", label: "HTML Tabel (.html)" },
      { value: "md", label: "Markdown Tabel (.md)" },
      { value: "pdf", label: "PDF (.pdf)" },
      { value: "docx", label: "Word (.docx)" },
    ],
    popular: true,
  },
  {
    id: "csv-to-other",
    title: "CSV ke Excel / JSON / HTML / MD / PDF",
    shortFrom: "CSV",
    shortTo: "MULTI",
    description: "Deteksi delimiter otomatis dan konversi CSV ke Excel (.xlsx), JSON, Markdown, atau PDF.",
    category: "data",
    accept: ".csv,.tsv,text/csv,text/tab-separated-values",
    outputTargets: [
      { value: "xlsx", label: "Excel (.xlsx)" },
      { value: "json", label: "JSON (.json)" },
      { value: "html", label: "HTML Tabel (.html)" },
      { value: "md", label: "Markdown Tabel (.md)" },
      { value: "pdf", label: "PDF (.pdf)" },
    ],
    options: { csvDelimiter: true },
  },
  {
    id: "json-to-other",
    title: "JSON ke Excel / CSV / YAML / XML / PDF",
    shortFrom: "JSON",
    shortTo: "MULTI",
    description: "Ratakan data JSON terstruktur menjadi tabel Excel, CSV, YAML, XML, atau laporan PDF.",
    category: "data",
    accept: ".json,application/json",
    outputTargets: [
      { value: "xlsx", label: "Excel (.xlsx)" },
      { value: "csv", label: "CSV (.csv)" },
      { value: "yaml", label: "YAML (.yaml)" },
      { value: "xml", label: "XML (.xml)" },
      { value: "pdf", label: "PDF (.pdf)" },
    ],
  },
  {
    id: "yaml-xml-convert",
    title: "YAML / XML ke JSON / CSV",
    shortFrom: "YAML/XML",
    shortTo: "JSON/CSV",
    description: "Konversi file konfigurasi YAML atau dokumen XML menjadi JSON rapi atau CSV.",
    category: "data",
    accept: ".yaml,.yml,.xml,text/yaml,application/xml,text/xml",
    outputTargets: [
      { value: "json", label: "JSON (.json)" },
      { value: "csv", label: "CSV (.csv)" },
      { value: "yaml", label: "YAML (.yaml)" },
      { value: "xml", label: "XML (.xml)" },
    ],
  },

  // Arsip ZIP
  {
    id: "zip-create",
    title: "Buat Arsip ZIP",
    shortFrom: "FILE+",
    shortTo: "ZIP",
    description: "Gabungkan dan kompres banyak file sekaligus menjadi satu arsip ZIP praktis.",
    category: "arsip",
    accept: "*/*",
    multiple: true,
  },
  {
    id: "zip-extract",
    title: "Ekstrak Arsip ZIP",
    shortFrom: "ZIP",
    shortTo: "FILES",
    description: "Buka isi arsip ZIP langsung di browser dan unduh file tertentu satu per satu.",
    category: "arsip",
    accept: ".zip,application/zip,application/x-zip-compressed",
  },
];

export function findToolById(id: string): ConverterTool | undefined {
  return CONVERTER_TOOLS.find((t) => t.id === id);
}
