import { PDFDocument, degrees, rgb, StandardFonts } from "pdf-lib";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import PptxGenJS from "pptxgenjs";
import QRCode from "qrcode";
import {
  escapeHtml,
  getExtension,
  htmlToMarkdown,
  jsonToRows,
  jsonToXml,
  jsonToYaml,
  markdownToPlainText,
  parseCsvRows,
  parsePageRanges,
  rowsToCsv,
  rowsToHtmlTable,
  rowsToJsonObjects,
  rowsToMarkdownTable,
  sanitizeFilename,
  stripExtension,
  xmlToJsonSimple,
  yamlToJson,
} from "./textData";
import {
  extractDocxContent,
  extractPdfPagesText,
  fileToBase64,
  htmlToPdfFidelity,
  loadPdfDocument,
  markdownToHtml,
  multiSheetToDocxBlob,
  multiSheetToPdfBlob,
  pdfToDocxFidelity,
  renderPdfPageToBlob,
  rowsToPdfBlob,
  textToDocxBlob,
  textToPdfBlob,
  textToPptxBlob,
  wordToPdfFidelity,
  type SheetData,
} from "./docHelpers";
import { htmlToDocxBlob } from "./htmlToDocx";

export interface ConversionOutputFile {
  name: string;
  mimeType: string;
  blob: Blob;
  url: string;
  size: number;
  previewText?: string;
  previewImageUrl?: string;
}

export interface ConversionOptions {
  targetFormat?: string;
  quality?: number; // 0.1 - 1
  scale?: number; // 1 - 4
  maxWidth?: number; // px
  pageRange?: string;
  rotation?: number; // 90 | 180 | 270
  watermarkText?: string;
  watermarkOpacity?: number; // 0.1 - 0.8
  pageNumberPosition?: "left" | "center" | "right";
  pdfToWordMode?: "exact" | "editable" | "ocr";
  compressLevel?: "printer" | "ebook" | "screen";
  pdfPageSize?: "a4" | "letter" | "fit";
  csvDelimiter?: string;
  textInput?: string;
  qrColor?: string;
}

async function runServerOcr(
  base64Data: string,
  mimeType: string,
  outputFormat: "text" | "markdown"
): Promise<string> {
  const res = await fetch("/api/ocr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base64Data, mimeType, outputFormat }),
  });

  if (res.status === 413) {
    let customMessage = "";
    try {
      const errBody = await res.json();
      if (errBody?.error) customMessage = String(errBody.error);
    } catch {
      // non-JSON 413 from hosting edge
    }
    throw new Error(
      customMessage ||
        "Ukuran file terlalu besar untuk OCR di server ini (maksimal ~4 MB di Netlify). Kompres atau bagi halaman file terlebih dahulu."
    );
  }

  let data: { text?: string; error?: string } | null = null;
  try {
    data = (await res.json()) as { text?: string; error?: string };
  } catch {
    throw new Error(
      res.ok
        ? "Respons OCR dari server tidak valid."
        : "Gagal menjalankan OCR pada server. Coba lagi beberapa saat."
    );
  }

  if (!res.ok) throw new Error(data?.error || "Gagal menjalankan OCR pada server.");
  return String(data?.text || "");
}

let ghostscriptAvailable: boolean | null = null;

async function prepareOcrImageIfLarge(file: File): Promise<{ base64: string; mime: string }> {
  const rawMime =
    file.type ||
    (getExtension(file.name) === "pdf"
      ? "application/pdf"
      : getExtension(file.name) === "png"
      ? "image/png"
      : "image/jpeg");

  // Only compress input sent to vision OCR when image > 3.5 MB (never alters format converter outputs)
  if (!rawMime.startsWith("image/") || file.size <= 3.5 * 1024 * 1024) {
    return { base64: await fileToBase64(file), mime: rawMime };
  }

  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const img = await loadImageElement(url);
    const maxDim = 2200;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { base64: await fileToBase64(file), mime: rawMime };
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (!blob) return { base64: await fileToBase64(file), mime: rawMime };
    return { base64: await fileToBase64(blob), mime: "image/jpeg" };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}

function makeOutput(
  name: string,
  blob: Blob,
  extras?: { previewText?: string; previewImageUrl?: string }
): ConversionOutputFile {
  const safeName = sanitizeFilename(name);
  const url = URL.createObjectURL(blob);
  return {
    name: safeName,
    mimeType: blob.type || "application/octet-stream",
    blob,
    url,
    size: blob.size,
    ...extras,
  };
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gagal memuat file gambar."));
    img.src = src;
  });
}

async function convertImageFile(
  file: File,
  format: "png" | "jpg" | "webp",
  quality: number,
  maxWidth?: number,
  scale = 1
): Promise<ConversionOutputFile> {
  const isSvg = file.type === "image/svg+xml" || getExtension(file.name) === "svg";
  const srcUrl = isSvg
    ? URL.createObjectURL(new Blob([await file.text()], { type: "image/svg+xml;charset=utf-8" }))
    : URL.createObjectURL(file);

  try {
    const img = await loadImageElement(srcUrl);
    let targetW = (img.naturalWidth || img.width || 800) * scale;
    let targetH = (img.naturalHeight || img.height || 600) * scale;

    if (maxWidth && maxWidth > 0 && targetW > maxWidth) {
      const ratio = maxWidth / targetW;
      targetW = maxWidth;
      targetH = targetH * ratio;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(targetW));
    canvas.height = Math.max(1, Math.round(targetH));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas tidak tersedia di browser ini.");

    if (format === "jpg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const mime = format === "jpg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Gagal mengonversi gambar."))),
        mime,
        quality
      );
    });
    const outName = `${stripExtension(file.name)}.${format}`;
    canvas.width = 0;
    canvas.height = 0;
    return makeOutput(outName, blob, { previewImageUrl: URL.createObjectURL(blob) });
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

function rowsToXlsxBlob(rows: unknown[][], sheetName = "Sheet1"): Blob {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function buildMultiSheetHtml(sheets: SheetData[], docTitle: string): string {
  const sections = sheets
    .map((sheet) => {
      if (sheet.rows.length === 0) {
        return `<section><h2>${escapeHtml(sheet.name)}</h2><p>Tidak ada data pada sheet ini.</p></section>`;
      }
      const colCount = Math.max(...sheet.rows.map((r) => r.length));
      const head = Array.from(
        { length: colCount },
        (_, i) => `<th>${escapeHtml(String(sheet.rows[0][i] ?? ""))}</th>`
      ).join("");
      const body = sheet.rows
        .slice(1)
        .map(
          (r) =>
            `<tr>${Array.from(
              { length: colCount },
              (_, i) => `<td>${escapeHtml(String(r[i] ?? ""))}</td>`
            ).join("")}</tr>`
        )
        .join("\n");
      return `<section><h2>${escapeHtml(sheet.name)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; }
    h1 { font-size: 20px; margin-bottom: 16px; }
    h2 { font-size: 16px; margin: 24px 0 10px; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <h1>${escapeHtml(docTitle)}</h1>
  ${sections}
</body>
</html>`;
}

export async function runConversion(
  toolId: string,
  files: File[],
  options: ConversionOptions,
  onProgress?: (label: string, percent: number) => void
): Promise<ConversionOutputFile[]> {
  const report = (label: string, pct: number) => onProgress?.(label, Math.min(100, Math.max(0, pct)));

  switch (toolId) {
    case "pdf-to-word": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const mode = options.pdfToWordMode || "editable";
      const buf = await file.arrayBuffer();

      if (mode === "ocr") {
        report("Mengekstrak teks & tabel PDF dengan OCR...", 45);
        const base64 = await fileToBase64(file);
        const md = await runServerOcr(base64, "application/pdf", "markdown");
        report("Menyusun file Word (.docx)...", 85);
        const docxBlob = await htmlToDocxBlob(markdownToHtml(md, stripExtension(file.name)));
        return [makeOutput(`${stripExtension(file.name)}.docx`, docxBlob, { previewText: md.slice(0, 700) })];
      }

      const res = await pdfToDocxFidelity(buf, mode, report);
      // If editable mode found 0 selectable text (scanned PDF), automatically fall back to exact visual layout
      if (mode === "editable" && !res.hasText) {
        report("PDF berupa scan gambar, menyalin tampilan identik...", 70);
        const exactRes = await pdfToDocxFidelity(buf, "exact", report);
        return [makeOutput(`${stripExtension(file.name)}.docx`, exactRes.blob)];
      }
      return [
        makeOutput(`${stripExtension(file.name)}.docx`, res.blob, {
          previewText: res.previewText || undefined,
        }),
      ];
    }

    case "word-to-pdf": {
      const file = files[0];
      if (!file) throw new Error("Pilih file Word (.docx) terlebih dahulu.");
      report("Membaca dokumen Word...", 10);
      const buf = await file.arrayBuffer();
      const pdfBlob = await wordToPdfFidelity(buf, report);
      return [makeOutput(`${stripExtension(file.name)}.pdf`, pdfBlob)];
    }

    case "word-to-other": {
      const file = files[0];
      if (!file) throw new Error("Pilih file Word (.docx) terlebih dahulu.");
      const target = options.targetFormat || "html";
      report("Membaca dokumen Word...", 40);
      const buf = await file.arrayBuffer();
      const { html, text, primaryFont } = await extractDocxContent(buf);
      report("Mengonversi format...", 80);

      if (target === "html") {
        const fontPrefix = primaryFont ? `"${primaryFont.replace(/"/g, '\\"')}", ` : "";
        const docHtml = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(stripExtension(file.name))}</title><style>body{font-family:${fontPrefix}system-ui,sans-serif;max-width:780px;margin:40px auto;line-height:1.65;color:#0f172a;padding:0 24px;}table{border-collapse:collapse;width:100%;margin:16px 0;}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;}th{background:#f1f5f9;}img{max-width:100%;height:auto;}</style></head><body>${html}</body></html>`;
        const blob = new Blob([docHtml], { type: "text/html;charset=utf-8" });
        return [makeOutput(`${stripExtension(file.name)}.html`, blob, { previewText: text.slice(0, 600) })];
      }
      if (target === "md") {
        const md = htmlToMarkdown(html);
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
        return [makeOutput(`${stripExtension(file.name)}.md`, blob, { previewText: md.slice(0, 600) })];
      }
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      return [makeOutput(`${stripExtension(file.name)}.txt`, blob, { previewText: text.slice(0, 600) })];
    }

    case "pdf-to-text": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const target = options.targetFormat || "txt";
      const buf = await file.arrayBuffer();
      const pages = await extractPdfPagesText(buf, (cur, total) => {
        report(`Membaca halaman ${cur} dari ${total}...`, 15 + (cur / total) * 70);
      });
      const joined = pages
        .map((p) => (target === "md" ? `## Halaman ${p.pageNumber}\n\n${p.text}` : `--- Halaman ${p.pageNumber} ---\n${p.text}`))
        .join("\n\n");

      if (target === "html") {
        const html = markdownToHtml(
          pages.map((p) => `## Halaman ${p.pageNumber}\n\n${p.text}`).join("\n\n"),
          stripExtension(file.name)
        );
        return [
          makeOutput(`${stripExtension(file.name)}.html`, new Blob([html], { type: "text/html;charset=utf-8" }), {
            previewText: joined.slice(0, 600),
          }),
        ];
      }
      const ext = target === "md" ? "md" : "txt";
      const mime = target === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8";
      return [
        makeOutput(`${stripExtension(file.name)}.${ext}`, new Blob([joined], { type: mime }), {
          previewText: joined.slice(0, 600),
        }),
      ];
    }

    case "pdf-to-pptx": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const scale = options.scale || 2;
      const buf = await file.arrayBuffer();
      const pdf = await loadPdfDocument(buf);
      const firstPage = await pdf.getPage(1);
      const firstVp = firstPage.getViewport({ scale: 1 });
      const pptx = new PptxGenJS();
      pptx.title = stripExtension(file.name);

      // Match PowerPoint deck dimensions to original PDF page ratio (inches = pt / 72)
      const wIn = Math.min(20, Math.max(4, firstVp.width / 72));
      const hIn = Math.min(20, Math.max(4, firstVp.height / 72));
      pptx.defineLayout({ name: "PDF_EXACT", width: wIn, height: hIn });
      pptx.layout = "PDF_EXACT";

      for (let i = 1; i <= pdf.numPages; i++) {
        report(`Merender slide ${i} dari ${pdf.numPages}...`, (i / pdf.numPages) * 85);
        const { dataUrl, width, height } = await renderPdfPageToBlob(pdf, i, scale, "png", 1);
        const slide = pptx.addSlide();
        const aspect = width / height;
        let w = wIn;
        let h = w / aspect;
        if (h > hIn) {
          h = hIn;
          w = h * aspect;
        }
        slide.addImage({ data: dataUrl, x: (wIn - w) / 2, y: (hIn - h) / 2, w, h });
      }
      report("Menyusun file PowerPoint (.pptx)...", 92);
      const raw = await pptx.write({ outputType: "blob" });
      const blob = raw instanceof Blob ? raw : new Blob([raw as ArrayBuffer]);
      return [makeOutput(`${stripExtension(file.name)}.pptx`, blob)];
    }

    case "md-to-doc": {
      const file = files[0];
      if (!file && !options.textInput?.trim()) {
        throw new Error("Pilih file Markdown/TXT atau isi teks terlebih dahulu.");
      }
      const content = file ? await file.text() : options.textInput || "";
      const baseName = file ? stripExtension(file.name) : "dokumen";
      const target = options.targetFormat || "docx";
      const html = markdownToHtml(content, baseName);
      report("Mengonversi dokumen...", 40);

      if (target === "docx") {
        const blob = await htmlToDocxBlob(html);
        return [makeOutput(`${baseName}.docx`, blob, { previewText: content.slice(0, 500) })];
      }
      if (target === "pdf") {
        const pageSize = options.pdfPageSize === "letter" ? "letter" : "a4";
        const blob = await htmlToPdfFidelity(html, pageSize, report);
        return [makeOutput(`${baseName}.pdf`, blob)];
      }
      if (target === "pptx") {
        const blob = await textToPptxBlob(content, baseName);
        return [makeOutput(`${baseName}.pptx`, blob, { previewText: content.slice(0, 500) })];
      }
      return [
        makeOutput(`${baseName}.html`, new Blob([html], { type: "text/html;charset=utf-8" }), {
          previewText: html.slice(0, 500),
        }),
      ];
    }

    case "html-to-doc": {
      const file = files[0];
      if (!file) throw new Error("Pilih file HTML terlebih dahulu.");
      const rawHtml = await file.text();
      const baseName = stripExtension(file.name);
      const target = options.targetFormat || "pdf";
      report("Mengonversi file HTML...", 40);

      if (target === "md") {
        const md = htmlToMarkdown(rawHtml);
        return [
          makeOutput(`${baseName}.md`, new Blob([md], { type: "text/markdown;charset=utf-8" }), {
            previewText: md.slice(0, 600),
          }),
        ];
      }
      if (target === "txt") {
        const plain = markdownToPlainText(htmlToMarkdown(rawHtml));
        return [
          makeOutput(`${baseName}.txt`, new Blob([plain], { type: "text/plain;charset=utf-8" }), {
            previewText: plain.slice(0, 600),
          }),
        ];
      }
      if (target === "docx") {
        return [makeOutput(`${baseName}.docx`, await htmlToDocxBlob(rawHtml))];
      }
      const pageSize = options.pdfPageSize === "letter" ? "letter" : "a4";
      return [makeOutput(`${baseName}.pdf`, await htmlToPdfFidelity(rawHtml, pageSize, report))];
    }

    case "pdf-merge": {
      if (files.length < 2) throw new Error("Pilih minimal 2 file PDF untuk digabungkan.");
      const merged = await PDFDocument.create();
      for (let i = 0; i < files.length; i++) {
        report(`Menggabungkan ${files[i].name}...`, ((i + 1) / files.length) * 85);
        const bytes = await files[i].arrayBuffer();
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const copied = await merged.copyPages(doc, doc.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      const saved = await merged.save();
      const blob = new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" });
      return [makeOutput("gabungan-dokumen.pdf", blob)];
    }

    case "pdf-split": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const bytes = await file.arrayBuffer();
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const total = src.getPageCount();
      const selected = parsePageRanges(options.pageRange || "all", total);
      if (selected.length === 0) throw new Error(`Rentang halaman tidak valid. Total halaman: ${total}.`);

      if (options.targetFormat === "burst") {
        const zip = new JSZip();
        for (let i = 0; i < selected.length; i++) {
          const pNum = selected[i];
          report(`Memisah halaman ${pNum}...`, ((i + 1) / selected.length) * 85);
          const part = await PDFDocument.create();
          const [page] = await part.copyPages(src, [pNum - 1]);
          part.addPage(page);
          zip.file(`${stripExtension(file.name)}-hal-${pNum}.pdf`, await part.save());
        }
        const zipBlob = await zip.generateAsync({ type: "blob" });
        return [makeOutput(`${stripExtension(file.name)}-halaman.zip`, zipBlob)];
      }

      report("Menyimpan halaman pilihan...", 70);
      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(
        src,
        selected.map((p) => p - 1)
      );
      copied.forEach((p) => outDoc.addPage(p));
      const saved = await outDoc.save();
      return [
        makeOutput(
          `${stripExtension(file.name)}-split.pdf`,
          new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" })
        ),
      ];
    }

    case "pdf-compress": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const level = options.compressLevel || "ebook";
      report("Mengompres PDF tanpa merusak teks & vektor...", 35);

      const bytes = await file.arrayBuffer();
      let candidateBlob: Blob | null = null;

      // Try lossless-text Ghostscript vector compression on server first (skip if known unavailable or >30 MB)
      if (ghostscriptAvailable !== false && file.size <= 30 * 1024 * 1024) {
        try {
          const base64Data = await fileToBase64(file);
          const res = await fetch("/api/compress-pdf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ base64Data, level }),
          });
          if (res.status === 501) {
            ghostscriptAvailable = false;
          } else if (res.ok) {
            ghostscriptAvailable = true;
            const gsBlob = await res.blob();
            if (gsBlob.size > 0 && gsBlob.size < file.size) {
              candidateBlob = gsBlob;
            }
          }
        } catch {
          // Fallback to pdf-lib object stream optimization below
        }
      }

      if (!candidateBlob) {
        report("Mengoptimalkan struktur internal PDF...", 75);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const saved = await doc.save({ useObjectStreams: true, addDefaultPage: false });
        const libBlob = new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" });
        candidateBlob = libBlob.size < file.size ? libBlob : new Blob([bytes], { type: "application/pdf" });
      }

      return [makeOutput(`${stripExtension(file.name)}-kompres.pdf`, candidateBlob)];
    }

    case "pdf-to-image": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const format = (options.targetFormat as "png" | "jpg" | "webp") || "png";
      const scale = options.scale || 2;
      const quality = options.quality ?? 0.94;
      const buf = await file.arrayBuffer();
      const pdf = await loadPdfDocument(buf);
      const pages = parsePageRanges(options.pageRange || "all", pdf.numPages);
      if (pages.length === 0) throw new Error(`Rentang halaman tidak valid. Total: ${pdf.numPages}.`);

      const outputs: ConversionOutputFile[] = [];
      for (let i = 0; i < pages.length; i++) {
        const pNum = pages[i];
        report(`Merender halaman ${pNum} (${i + 1}/${pages.length})...`, ((i + 1) / pages.length) * 90);
        const { blob } = await renderPdfPageToBlob(pdf, pNum, scale, format, quality, false);
        outputs.push(
          makeOutput(`${stripExtension(file.name)}-hal-${pNum}.${format}`, blob, {
            previewImageUrl: URL.createObjectURL(blob),
          })
        );
      }
      return outputs;
    }

    case "image-to-pdf": {
      if (files.length === 0) throw new Error("Pilih minimal 1 gambar.");
      const mode = options.pdfPageSize || "fit";
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: mode === "letter" ? "letter" : "a4", compress: true });
      doc.deletePage(1);

      for (let i = 0; i < files.length; i++) {
        const imgFile = files[i];
        report(`Memasukkan ${imgFile.name}...`, ((i + 1) / files.length) * 90);
        const url = URL.createObjectURL(imgFile);
        try {
          const img = await loadImageElement(url);
          const natW = img.naturalWidth || img.width;
          const natH = img.naturalHeight || img.height;
          const isPng = imgFile.type === "image/png" || getExtension(imgFile.name) === "png";
          const isJpg = imgFile.type === "image/jpeg" || getExtension(imgFile.name) === "jpg" || getExtension(imgFile.name) === "jpeg";

          let imgData: string;
          let imgType: "PNG" | "JPEG";
          if (isJpg) {
            // Embed original JPEG bytes untouched (zero re-compression loss!)
            const b64 = await fileToBase64(imgFile);
            imgData = `data:image/jpeg;base64,${b64}`;
            imgType = "JPEG";
          } else if (isPng) {
            // Embed original PNG bytes untouched (preserves alpha & lossless sharpness!)
            const b64 = await fileToBase64(imgFile);
            imgData = `data:image/png;base64,${b64}`;
            imgType = "PNG";
          } else {
            const canvas = document.createElement("canvas");
            canvas.width = natW;
            canvas.height = natH;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas tidak tersedia.");
            ctx.drawImage(img, 0, 0);
            imgData = canvas.toDataURL("image/png");
            imgType = "PNG";
          }

          if (mode === "fit") {
            const mmW = natW * 0.264583;
            const mmH = natH * 0.264583;
            doc.addPage([mmW, mmH], mmW > mmH ? "landscape" : "portrait");
            doc.addImage(imgData, imgType, 0, 0, mmW, mmH);
          } else {
            const fmt = mode === "letter" ? "letter" : "a4";
            const orientation = natW > natH ? "landscape" : "portrait";
            doc.addPage(fmt, orientation);
            const pw = doc.internal.pageSize.getWidth();
            const ph = doc.internal.pageSize.getHeight();
            const margin = 10;
            const availW = pw - margin * 2;
            const availH = ph - margin * 2;
            const ratio = Math.min(availW / natW, availH / natH);
            const w = natW * ratio;
            const h = natH * ratio;
            doc.addImage(imgData, imgType, (pw - w) / 2, (ph - h) / 2, w, h);
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      const name = files.length === 1 ? `${stripExtension(files[0].name)}.pdf` : "gambar-gabungan.pdf";
      return [makeOutput(name, doc.output("blob"))];
    }

    case "pdf-rotate": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const angle = options.rotation || 90;
      const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      const pages = parsePageRanges(options.pageRange || "all", doc.getPageCount());
      if (pages.length === 0) throw new Error("Rentang halaman tidak valid.");
      report("Memutar halaman PDF...", 60);
      pages.forEach((pNum) => {
        const page = doc.getPage(pNum - 1);
        const current = page.getRotation().angle;
        page.setRotation(degrees((current + angle) % 360));
      });
      const saved = await doc.save();
      return [
        makeOutput(
          `${stripExtension(file.name)}-putar.pdf`,
          new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" })
        ),
      ];
    }

    case "pdf-watermark": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const wmText = (options.watermarkText || "RAHASIA").trim();
      const opacity = options.watermarkOpacity ?? 0.22;
      const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      report("Menambahkan watermark...", 60);

      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        const fontSize = Math.max(24, Math.min(72, Math.min(width, height) / Math.max(4, wmText.length * 0.55)));
        const textWidth = font.widthOfTextAtSize(wmText, fontSize);
        page.drawText(wmText, {
          x: (width - textWidth * 0.7) / 2,
          y: height / 2 - fontSize / 2,
          size: fontSize,
          font,
          color: rgb(0.25, 0.32, 0.45),
          opacity,
          rotate: degrees(35),
        });
      }
      const saved = await doc.save();
      return [
        makeOutput(
          `${stripExtension(file.name)}-watermark.pdf`,
          new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" })
        ),
      ];
    }

    case "pdf-page-numbers": {
      const file = files[0];
      if (!file) throw new Error("Pilih file PDF terlebih dahulu.");
      const pos = options.pageNumberPosition || "center";
      const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = doc.getPages();
      report("Menambahkan nomor halaman...", 65);
      pages.forEach((page, idx) => {
        const { width } = page.getSize();
        const label = `${idx + 1} / ${pages.length}`;
        const textW = font.widthOfTextAtSize(label, 10);
        const x = pos === "left" ? 32 : pos === "right" ? width - textW - 32 : (width - textW) / 2;
        page.drawText(label, {
          x,
          y: 20,
          size: 10,
          font,
          color: rgb(0.39, 0.45, 0.55),
        });
      });
      const saved = await doc.save();
      return [
        makeOutput(
          `${stripExtension(file.name)}-bernomor.pdf`,
          new Blob([saved.buffer as ArrayBuffer], { type: "application/pdf" })
        ),
      ];
    }

    case "ocr-extract": {
      const file = files[0];
      if (!file) throw new Error("Pilih gambar atau PDF hasil scan.");
      const target = options.targetFormat || "docx";
      report("Membaca file untuk OCR...", 25);
      const { base64, mime } = await prepareOcrImageIfLarge(file);
      report("Mengekstrak teks & tabel dengan AI Vision OCR...", 60);
      const extracted = await runServerOcr(base64, mime, target === "md" || target === "docx" || target === "pdf" ? "markdown" : "text");
      const baseName = `${stripExtension(file.name)}-ocr`;

      if (target === "docx") {
        return [makeOutput(`${baseName}.docx`, await textToDocxBlob(extracted, baseName), { previewText: extracted.slice(0, 800) })];
      }
      if (target === "pdf") {
        return [makeOutput(`${baseName}.pdf`, await textToPdfBlob(extracted, "a4", baseName), { previewText: extracted.slice(0, 800) })];
      }
      const ext = target === "md" ? "md" : "txt";
      return [
        makeOutput(
          `${baseName}.${ext}`,
          new Blob([extracted], { type: ext === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8" }),
          { previewText: extracted.slice(0, 800) }
        ),
      ];
    }

    case "image-convert": {
      if (files.length === 0) throw new Error("Pilih minimal 1 file gambar.");
      const fmt = (options.targetFormat as "png" | "jpg" | "webp") || "webp";
      const quality = options.quality ?? 0.92;
      const outputs: ConversionOutputFile[] = [];
      for (let i = 0; i < files.length; i++) {
        report(`Mengonversi ${files[i].name}...`, ((i + 1) / files.length) * 95);
        outputs.push(await convertImageFile(files[i], fmt, quality));
      }
      return outputs;
    }

    case "image-resize": {
      if (files.length === 0) throw new Error("Pilih minimal 1 file gambar.");
      const fmt = (options.targetFormat as "png" | "jpg" | "webp") || "webp";
      const quality = options.quality ?? 0.85;
      const maxWidth = options.maxWidth || 1280;
      const outputs: ConversionOutputFile[] = [];
      for (let i = 0; i < files.length; i++) {
        report(`Mengubah ukuran ${files[i].name}...`, ((i + 1) / files.length) * 95);
        outputs.push(await convertImageFile(files[i], fmt, quality, maxWidth));
      }
      return outputs;
    }

    case "svg-to-raster": {
      const file = files[0];
      if (!file) throw new Error("Pilih file SVG terlebih dahulu.");
      const fmt = (options.targetFormat as "png" | "jpg" | "webp") || "png";
      const scale = options.scale || 2;
      const quality = options.quality ?? 0.95;
      report("Merasterisasi SVG...", 65);
      return [await convertImageFile(file, fmt, quality, undefined, scale)];
    }

    case "text-to-qr": {
      const value = (options.textInput || "").trim();
      if (!value) throw new Error("Masukkan URL atau teks untuk dibuat menjadi QR Code.");
      const target = options.targetFormat || "png";
      const color = options.qrColor || "#0F172A";
      report("Membuat QR Code...", 60);

      if (target === "svg") {
        const svgStr = await QRCode.toString(value, {
          type: "svg",
          margin: 2,
          color: { dark: color, light: "#FFFFFF" },
        });
        const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
        return [makeOutput("qrcode.svg", blob, { previewImageUrl: URL.createObjectURL(blob) })];
      }

      const dataUrl = await QRCode.toDataURL(value, {
        width: 1024,
        margin: 2,
        color: { dark: color, light: "#FFFFFF" },
      });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      return [makeOutput("qrcode.png", blob, { previewImageUrl: URL.createObjectURL(blob) })];
    }

    case "excel-to-other": {
      const file = files[0];
      if (!file) throw new Error("Pilih file Excel (.xlsx / .xls) terlebih dahulu.");
      const target = options.targetFormat || "csv";
      report("Membaca seluruh sheet Excel...", 35);
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      const baseName = stripExtension(file.name);
      const sheets: SheetData[] = wb.SheetNames.map((name) => ({
        name,
        rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: "", raw: false }),
      }));
      report("Menyusun hasil konversi lengkap...", 78);

      if (target === "csv") {
        if (sheets.length === 1) {
          const csv = "\uFEFF" + rowsToCsv(sheets[0].rows);
          return [makeOutput(`${baseName}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" }), { previewText: csv.slice(0, 700) })];
        }
        const zip = new JSZip();
        sheets.forEach((s) => {
          zip.file(`${sanitizeFilename(s.name)}.csv`, "\uFEFF" + rowsToCsv(s.rows));
        });
        return [makeOutput(`${baseName}-csv.zip`, await zip.generateAsync({ type: "blob" }))];
      }
      if (target === "json") {
        const jsonPayload =
          sheets.length === 1
            ? XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" })
            : Object.fromEntries(wb.SheetNames.map((name) => [name, XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" })]));
        const jsonStr = JSON.stringify(jsonPayload, null, 2);
        return [makeOutput(`${baseName}.json`, new Blob([jsonStr], { type: "application/json;charset=utf-8" }), { previewText: jsonStr.slice(0, 700) })];
      }
      if (target === "md") {
        const md = sheets.map((s) => (sheets.length > 1 ? `## ${s.name}\n\n${rowsToMarkdownTable(s.rows)}` : rowsToMarkdownTable(s.rows))).join("\n\n");
        return [makeOutput(`${baseName}.md`, new Blob([md], { type: "text/markdown;charset=utf-8" }), { previewText: md.slice(0, 700) })];
      }
      if (target === "html") {
        const html = sheets.length === 1 ? rowsToHtmlTable(sheets[0].rows, baseName) : buildMultiSheetHtml(sheets, baseName);
        return [makeOutput(`${baseName}.html`, new Blob([html], { type: "text/html;charset=utf-8" }), { previewText: rowsToMarkdownTable(sheets[0]?.rows.slice(0, 10) || []) })];
      }
      if (target === "docx") {
        return [makeOutput(`${baseName}.docx`, await multiSheetToDocxBlob(sheets, baseName))];
      }
      return [makeOutput(`${baseName}.pdf`, multiSheetToPdfBlob(sheets, baseName))];
    }

    case "csv-to-other": {
      const file = files[0];
      if (!file) throw new Error("Pilih file CSV terlebih dahulu.");
      const target = options.targetFormat || "xlsx";
      const text = await file.text();
      const rows = parseCsvRows(text, options.csvDelimiter || undefined);
      const baseName = stripExtension(file.name);
      report("Mengonversi seluruh data CSV...", 65);

      if (target === "xlsx") return [makeOutput(`${baseName}.xlsx`, rowsToXlsxBlob(rows, baseName))];
      if (target === "json") {
        const jsonStr = JSON.stringify(rowsToJsonObjects(rows), null, 2);
        return [makeOutput(`${baseName}.json`, new Blob([jsonStr], { type: "application/json;charset=utf-8" }), { previewText: jsonStr.slice(0, 700) })];
      }
      if (target === "md") {
        const md = rowsToMarkdownTable(rows);
        return [makeOutput(`${baseName}.md`, new Blob([md], { type: "text/markdown;charset=utf-8" }), { previewText: md.slice(0, 700) })];
      }
      if (target === "html") {
        const html = rowsToHtmlTable(rows, baseName);
        return [makeOutput(`${baseName}.html`, new Blob([html], { type: "text/html;charset=utf-8" }))];
      }
      return [makeOutput(`${baseName}.pdf`, rowsToPdfBlob(rows, baseName))];
    }

    case "json-to-other": {
      const file = files[0];
      if (!file) throw new Error("Pilih file JSON terlebih dahulu.");
      const target = options.targetFormat || "xlsx";
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const baseName = stripExtension(file.name);
      report("Mengonversi seluruh data JSON...", 65);

      if (target === "xlsx") return [makeOutput(`${baseName}.xlsx`, rowsToXlsxBlob(jsonToRows(parsed), baseName))];
      if (target === "csv") {
        const csv = "\uFEFF" + rowsToCsv(jsonToRows(parsed));
        return [makeOutput(`${baseName}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" }), { previewText: csv.slice(0, 700) })];
      }
      if (target === "yaml") {
        const yaml = jsonToYaml(parsed);
        return [makeOutput(`${baseName}.yaml`, new Blob([yaml], { type: "text/yaml;charset=utf-8" }), { previewText: yaml.slice(0, 700) })];
      }
      if (target === "xml") {
        const xml = jsonToXml(parsed, "data");
        return [makeOutput(`${baseName}.xml`, new Blob([xml], { type: "application/xml;charset=utf-8" }), { previewText: xml.slice(0, 700) })];
      }
      return [makeOutput(`${baseName}.pdf`, rowsToPdfBlob(jsonToRows(parsed), baseName))];
    }

    case "yaml-xml-convert": {
      const file = files[0];
      if (!file) throw new Error("Pilih file YAML atau XML terlebih dahulu.");
      const target = options.targetFormat || "json";
      const raw = await file.text();
      const ext = getExtension(file.name);
      const baseName = stripExtension(file.name);
      report("Mem-parsing struktur file...", 45);
      const parsed = ext === "xml" ? xmlToJsonSimple(raw) : yamlToJson(raw);

      if (target === "csv") {
        const csv = "\uFEFF" + rowsToCsv(jsonToRows(parsed));
        return [makeOutput(`${baseName}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" }), { previewText: csv.slice(0, 700) })];
      }
      if (target === "yaml") {
        const yaml = jsonToYaml(parsed);
        return [makeOutput(`${baseName}.yaml`, new Blob([yaml], { type: "text/yaml;charset=utf-8" }), { previewText: yaml.slice(0, 700) })];
      }
      if (target === "xml") {
        const xml = jsonToXml(parsed, "root");
        return [makeOutput(`${baseName}.xml`, new Blob([xml], { type: "application/xml;charset=utf-8" }), { previewText: xml.slice(0, 700) })];
      }
      const jsonStr = JSON.stringify(parsed, null, 2);
      return [makeOutput(`${baseName}.json`, new Blob([jsonStr], { type: "application/json;charset=utf-8" }), { previewText: jsonStr.slice(0, 700) })];
    }

    case "zip-create": {
      if (files.length === 0) throw new Error("Pilih minimal 1 file untuk dimasukkan ke ZIP.");
      const zip = new JSZip();
      for (let i = 0; i < files.length; i++) {
        report(`Menambahkan ${files[i].name}...`, ((i + 1) / files.length) * 80);
        zip.file(files[i].name, await files[i].arrayBuffer());
      }
      report("Mengompres arsip ZIP...", 90);
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      return [makeOutput("arsip-verbafile.zip", blob)];
    }

    case "zip-extract": {
      const file = files[0];
      if (!file) throw new Error("Pilih file ZIP terlebih dahulu.");
      report("Membaca isi arsip ZIP...", 30);
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries = Object.values(zip.files).filter((e) => !e.dir);
      if (entries.length === 0) throw new Error("Arsip ZIP tidak berisi file.");
      const outputs: ConversionOutputFile[] = [];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        report(`Mengekstrak ${entry.name}...`, 30 + ((i + 1) / entries.length) * 65);
        const blob = await entry.async("blob");
        const name = entry.name.split("/").pop() || entry.name;
        outputs.push(makeOutput(name, blob));
      }
      return outputs;
    }

    default:
      throw new Error(`Alat konversi "${toolId}" tidak ditemukan.`);
  }
}

export async function bundleOutputsAsZip(outputs: ConversionOutputFile[], zipName = "hasil-konversi.zip"): Promise<Blob> {
  const zip = new JSZip();
  const seen = new Map<string, number>();
  for (const file of outputs) {
    const count = seen.get(file.name) || 0;
    seen.set(file.name, count + 1);
    const name = count === 0 ? file.name : `${stripExtension(file.name)}-${count + 1}.${getExtension(file.name)}`;
    zip.file(name, file.blob);
  }
  return zip.generateAsync({ type: "blob" });
}
