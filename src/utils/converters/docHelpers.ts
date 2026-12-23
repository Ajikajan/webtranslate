import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { renderAsync } from "docx-preview";
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import JSZip from "jszip";
import mammoth from "mammoth";
import { Marked } from "marked";
import PptxGenJS from "pptxgenjs";
import { escapeHtml, splitContentIntoSlides } from "./textData";
import { htmlToDocxBlob } from "./htmlToDocx";
import {
  cleanPdfFontName,
  ensureHtmlFontsLoaded,
  getPrimaryFontFromDocxBytes,
  inspectAndLoadDocxFonts,
  replaceDocxThemeFontVars,
} from "./fontLoader";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const markedInstance = new Marked({ gfm: true, breaks: true });

export interface SheetData {
  name: string;
  rows: unknown[][];
}

export function markdownToHtml(md: string, title = "Dokumen"): string {
  const body = String(markedInstance.parse(md));
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: "DM Sans", system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.65; max-width: 780px; margin: 40px auto; padding: 0 24px; }
    h1 { font-size: 26px; line-height: 1.25; margin: 0 0 14px; font-weight: 700; }
    h2 { font-size: 20px; line-height: 1.3; margin: 22px 0 10px; font-weight: 700; }
    h3 { font-size: 16px; line-height: 1.35; margin: 18px 0 8px; font-weight: 600; }
    p { margin: 0 0 10px; }
    ul, ol { margin: 6px 0 12px 22px; padding: 0; }
    li { margin-bottom: 4px; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    tr:nth-child(even) td { background: #f8fafc; }
    pre { background: #f1f5f9; padding: 12px 14px; border-radius: 6px; overflow-x: auto; font-size: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 0.92em; }
    pre code { background: transparent; padding: 0; }
    blockquote { border-left: 3px solid #cbd5e1; margin: 12px 0; padding: 4px 14px; color: #475569; font-style: italic; }
    img { max-width: 100%; height: auto; }
    hr { border: 0; border-top: 1px solid #cbd5e1; margin: 18px 0; }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export async function waitForAssets(root: HTMLElement, targetDoc: globalThis.Document = document): Promise<void> {
  if ("fonts" in targetDoc) {
    try {
      await Promise.race([
        targetDoc.fonts.ready,
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // ignore font loading failures
    }
  }
  const imgs = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    })
  );
  await new Promise((r) => setTimeout(r, 60));
}

function isLegacyDocBinary(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 4) return false;
  const sig = new Uint8Array(bytes, 0, 4);
  return sig[0] === 0xd0 && sig[1] === 0xcf && sig[2] === 0x11 && sig[3] === 0xe0;
}

function wrapMammothHtmlForPdf(innerHtml: string, primaryFont?: string): string {
  const safeFont = primaryFont ? `"${primaryFont.replace(/"/g, '\\"')}", ` : "";
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: ${safeFont}system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.55; font-size: 13px; }
    h1 { font-size: 24px; line-height: 1.25; margin: 0 0 12px; font-weight: 700; }
    h2 { font-size: 19px; line-height: 1.3; margin: 18px 0 8px; font-weight: 700; }
    h3 { font-size: 15px; line-height: 1.35; margin: 14px 0 6px; font-weight: 600; }
    p { margin: 0 0 8px; }
    ul, ol { margin: 4px 0 10px 22px; padding: 0; }
    li { margin-bottom: 3px; }
    table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    img { max-width: 100%; height: auto; margin: 6px 0; }
  </style>
</head>
<body>${innerHtml}</body>
</html>`;
}

// Repairs ONLY malformed OOXML tags that crash docx-preview@0.4.1 (e.g., <m:nary>/<m:sPre> missing <m:e/>,
// dangling <w:commentReference>) without changing any text, font, color, margin, image, table, header, or footer.
async function sanitizeDocxForPreview(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(bytes.slice(0));
  const xmlFiles = Object.keys(zip.files).filter(
    (name) =>
      name.startsWith("word/") &&
      name.endsWith(".xml") &&
      !zip.files[name].dir &&
      !name.includes("styles") &&
      !name.includes("theme")
  );

  let validCommentIds = new Set<string>();
  const commentsFile = zip.file("word/comments.xml");
  if (commentsFile) {
    const commentsXml = await commentsFile.async("string");
    const docC = new DOMParser().parseFromString(commentsXml, "application/xml");
    const commentEls = docC.getElementsByTagNameNS("*", "comment");
    for (let i = 0; i < commentEls.length; i++) {
      const id = commentEls[i].getAttribute("w:id") || commentEls[i].getAttribute("id");
      if (id) validCommentIds.add(id);
    }
  }

  let modified = false;
  const serializer = new XMLSerializer();

  for (const path of xmlFiles) {
    const fileObj = zip.file(path);
    if (!fileObj) continue;
    const raw = await fileObj.async("string");
    if (!raw.includes("nary") && !raw.includes("sPre") && !raw.includes("commentReference") && !raw.includes("rad")) {
      continue;
    }

    const xmlDoc = new DOMParser().parseFromString(raw, "application/xml");
    if (xmlDoc.getElementsByTagName("parsererror").length > 0) continue;

    let fileChanged = false;
    const mathNs = "http://schemas.openxmlformats.org/officeDocument/2006/math";

    for (const tag of ["nary", "sPre", "rad"]) {
      const nodes = Array.from(xmlDoc.getElementsByTagNameNS("*", tag));
      for (const node of nodes) {
        const hasBase = Array.from(node.childNodes).some(
          (ch) => ch.nodeType === Node.ELEMENT_NODE && (ch as Element).localName === "e"
        );
        if (!hasBase) {
          const eNode = xmlDoc.createElementNS(node.namespaceURI || mathNs, "m:e");
          node.appendChild(eNode);
          fileChanged = true;
        }
      }
    }

    const commentRefs = Array.from(xmlDoc.getElementsByTagNameNS("*", "commentReference"));
    for (const ref of commentRefs) {
      const id = ref.getAttribute("w:id") || ref.getAttribute("id");
      if (!id || !validCommentIds.has(id)) {
        ref.parentNode?.removeChild(ref);
        fileChanged = true;
      }
    }

    if (fileChanged) {
      zip.file(path, serializer.serializeToString(xmlDoc));
      modified = true;
    }
  }

  if (!modified) return bytes;
  return await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

// High-fidelity Word (.docx) -> PDF using docx-preview, with lossless XML sanitizer retry & Mammoth fallback
export async function wordToPdfFidelity(
  bytes: ArrayBuffer,
  onProgress?: (label: string, percent: number) => void
): Promise<Blob> {
  if (isLegacyDocBinary(bytes)) {
    throw new Error(
      "File ini berformat Word lama (.doc). Simpan ulang sebagai .docx di Microsoft Word / Google Docs lalu unggah kembali."
    );
  }

  // Render inside a clean isolated iframe so VerbaFile's own app CSS (DM Sans, Plus Jakarta Sans, Tailwind resets)
  // can NEVER override or bleed into Word document fonts, headings, tables, or margins.
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-99999px";
  iframe.style.top = "0";
  iframe.style.width = "1280px";
  iframe.style.height = "1600px";
  iframe.style.border = "0";
  iframe.style.background = "#FFFFFF";
  iframe.setAttribute("sandbox", "allow-same-origin");
  document.body.appendChild(iframe);

  let fontCleanup: (() => void) | undefined;

  try {
    const idoc = iframe.contentDocument;
    const iwin = iframe.contentWindow || window;
    if (!idoc) throw new Error("Tidak dapat menyiapkan ruang pratinjau dokumen Word.");
    idoc.open();
    idoc.write(
      `<!doctype html><html lang="id"><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#FFFFFF;"></body></html>`
    );
    idoc.close();

    const host = idoc.createElement("div");
    host.style.background = "#FFFFFF";
    idoc.body.appendChild(host);
    const styleHost = idoc.createElement("div");

    onProgress?.("Memuat font asli & merender tata letak dokumen Word...", 20);
    // Patch missing w:ascii / w:hAnsi / w:cs / w:asciiTheme tags AND load embedded + metric-twin + Google Fonts into idoc
    const fontInfo = await inspectAndLoadDocxFonts(bytes, idoc, iwin);
    fontCleanup = fontInfo.cleanup;
    const sourceBytes = fontInfo.preparedBytes;

    let renderedByPreview = false;

    const fullFidelityOpts = {
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      experimental: true,
      useBase64URL: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      renderComments: false,
    };

    try {
      await renderAsync(sourceBytes.slice(0), host, styleHost, fullFidelityOpts);
      renderedByPreview = true;
    } catch {
      host.innerHTML = "";
      styleHost.innerHTML = "";
      onProgress?.("Memperbaiki struktur XML tanpa mengubah isi dokumen...", 24);
      let candidateBytes = sourceBytes;
      try {
        candidateBytes = await sanitizeDocxForPreview(sourceBytes);
      } catch {
        // proceed with prepared bytes
      }

      try {
        // Preserve FULL original width, height, fonts, margins, and page breaks — only disable experimental/altChunks
        await renderAsync(candidateBytes.slice(0), host, styleHost, {
          ...fullFidelityOpts,
          experimental: false,
          renderAltChunks: false,
        });
        renderedByPreview = true;
      } catch {
        renderedByPreview = false;
      }
    }

    if (!renderedByPreview) {
      // Fallback: extract full content (text, headings, lists, tables, and embedded images) via Mammoth
      onProgress?.("Mengonversi isi & gambar dokumen Word dengan mode kompatibel...", 30);
      const mammothRes = await mammoth.convertToHtml(
        { arrayBuffer: bytes.slice(0) },
        {
          convertImage: mammoth.images.imgElement(async (image) => {
            const b64 = await image.read("base64");
            return { src: `data:${image.contentType};base64,${b64}` };
          }),
        }
      );
      return await htmlToPdfFidelity(
        wrapMammothHtmlForPdf(mammothRes.value, fontInfo.primaryFont),
        "a4",
        onProgress
      );
    }

    // Set isolated base font strictly to the Word document's own primary font (never VerbaFile's DM Sans).
    const scriptSuffix =
      fontInfo.scriptFallbacks.length > 0
        ? `, ${fontInfo.scriptFallbacks.map((f) => `'${f.replace(/'/g, "\\'")}'`).join(", ")}`
        : "";
    const baseFontStack = fontInfo.primaryFont
      ? `'${fontInfo.primaryFont.replace(/'/g, "\\'")}'${scriptSuffix}`
      : scriptSuffix
      ? scriptSuffix.slice(2)
      : "";

    const baseStyle = idoc.createElement("style");
    baseStyle.setAttribute("data-vf-docx-base", "1");
    baseStyle.textContent = [
      `html, body { margin: 0; padding: 0; background: #FFFFFF;${baseFontStack ? ` font-family: ${baseFontStack};` : ""} }`,
      `.docx-wrapper { background: #FFFFFF !important; padding: 0 !important;${baseFontStack ? ` font-family: ${baseFontStack};` : ""} }`,
      `section.docx { margin: 0 !important; box-shadow: none !important;${baseFontStack ? ` font-family: ${baseFontStack};` : ""} }`,
    ].join("\n");
    idoc.head.appendChild(baseStyle);

    // Move docx-preview generated <style> tags into idoc.head, drop broken obfuscatedFont @font-face tags,
    // and replace any remaining var(--docx-*-font) with properly quoted literal font names.
    const styleNodes = Array.from(styleHost.querySelectorAll("style"));
    for (const sNode of styleNodes) {
      let css = sNode.textContent || "";
      if (/@font-face/i.test(css) && /obfuscatedFont/i.test(css)) {
        continue;
      }
      css = replaceDocxThemeFontVars(css, fontInfo.themeMap);
      if (scriptSuffix) {
        css = css.replace(/font-family\s*:\s*([^;}{]+)(;)/gi, (_m, val: string, semi: string) => {
          return `font-family: ${val}${scriptSuffix}${semi}`;
        });
      }
      sNode.textContent = css;
      sNode.setAttribute("data-vf-docx-style", "1");
      idoc.head.appendChild(sNode);
    }

    // Resolve any remaining inline var(--docx-*-font) and append script fallbacks directly
    host.querySelectorAll<HTMLElement>("[style*='font-family'], [style*='--docx-']").forEach((el) => {
      const rawStyle = el.getAttribute("style") || "";
      if (rawStyle.includes("--docx-")) {
        el.setAttribute("style", replaceDocxThemeFontVars(rawStyle, fontInfo.themeMap));
      }
      if (scriptSuffix && el.style.fontFamily) {
        el.style.fontFamily = `${el.style.fontFamily}${scriptSuffix}`;
      }
    });

    // Re-warm fonts now that docx-preview DOM nodes are attached inside idoc so newly referenced weights decode
    if ("fonts" in idoc && fontInfo.families.length > 0) {
      const warmTasks: Array<Promise<unknown>> = [];
      for (const fam of fontInfo.families.slice(0, 20)) {
        const safe = fam.replace(/"/g, '\\"');
        warmTasks.push(idoc.fonts.load(`400 16px "${safe}"`).catch(() => []));
        warmTasks.push(idoc.fonts.load(`700 16px "${safe}"`).catch(() => []));
        warmTasks.push(idoc.fonts.load(`italic 400 16px "${safe}"`).catch(() => []));
        warmTasks.push(idoc.fonts.load(`italic 700 16px "${safe}"`).catch(() => []));
      }
      await Promise.race([
        Promise.allSettled(warmTasks),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
    }

    await waitForAssets(host, idoc);

    const pageSections = Array.from(host.querySelectorAll("section.docx")) as HTMLElement[];
    const targets = pageSections.length > 0 ? pageSections : [host];

    const doc = new jsPDF({ unit: "pt", compress: true });
    doc.deletePage(1);

    for (let i = 0; i < targets.length; i++) {
      onProgress?.(`Mengonversi halaman ${i + 1} dari ${targets.length}...`, 25 + ((i + 1) / targets.length) * 65);
      const section = targets[i];
      const rect = section.getBoundingClientRect();
      const widthPx = Math.max(100, Math.ceil(rect.width || section.offsetWidth || 794));
      const heightPx = Math.max(100, Math.ceil(rect.height || section.offsetHeight || 1123));

      // If safe mode rendered a single tall continuous container, slice into A4 pages cleanly
      const isTallContinuous = targets.length === 1 && heightPx > widthPx * 1.65;
      if (isTallContinuous) {
        const a4WidthPt = 595.28;
        const a4HeightPt = 841.89;
        const sliceH = Math.max(200, Math.floor((a4HeightPt / a4WidthPt) * widthPx));
        const slices = Math.max(1, Math.ceil(heightPx / sliceH));
        for (let s = 0; s < slices; s++) {
          const srcY = s * sliceH;
          const srcH = Math.min(sliceH, heightPx - srcY);
          const safeScale = Math.min(2, Math.max(1, Math.sqrt(6_000_000 / Math.max(1, widthPx * srcH))));
          const canvas = await html2canvas(section, {
            scale: safeScale,
            useCORS: true,
            allowTaint: false,
            backgroundColor: "#FFFFFF",
            logging: false,
            x: 0,
            y: srcY,
            width: widthPx,
            height: srcH,
            windowWidth: Math.max(1200, widthPx),
            windowHeight: Math.min(heightPx, srcH + 120),
          });
          const drawH = (srcH * a4WidthPt) / widthPx;
          doc.addPage([a4WidthPt, a4HeightPt], "portrait");
          doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, a4WidthPt, drawH, undefined, "FAST");
          canvas.width = 0;
          canvas.height = 0;
          if (s % 2 === 1) await new Promise((r) => setTimeout(r, 0));
        }
        continue;
      }

      // Keep canvas safely inside browser pixel-area limits on giant pages or multi-MB docs
      const safeScale = Math.min(2, Math.max(1, Math.sqrt(8_000_000 / Math.max(1, widthPx * heightPx))));

      const canvas = await html2canvas(section, {
        scale: safeScale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#FFFFFF",
        logging: false,
        width: widthPx,
        height: heightPx,
        windowWidth: Math.max(1200, widthPx),
      });

      const widthPt = (widthPx * 72) / 96;
      const heightPt = (heightPx * 72) / 96;
      const orientation = widthPt > heightPt ? "landscape" : "portrait";
      doc.addPage([widthPt, heightPt], orientation);
      const imgData = canvas.toDataURL("image/jpeg", 0.96);
      doc.addImage(imgData, "JPEG", 0, 0, widthPt, heightPt, undefined, "FAST");

      // Release GPU/RAM canvas buffer immediately before rendering next page
      canvas.width = 0;
      canvas.height = 0;
      if (i % 2 === 1) await new Promise((r) => setTimeout(r, 0));
    }

    onProgress?.("Menyimpan file PDF...", 95);
    return doc.output("blob");
  } finally {
    fontCleanup?.();
    iframe.remove();
  }
}

// High-fidelity HTML / Markdown -> PDF preserving tables, headings, colors, bold/italic, lists, code, images
export async function htmlToPdfFidelity(
  html: string,
  pageSize: "a4" | "letter" = "a4",
  onProgress?: (label: string, percent: number) => void
): Promise<Blob> {
  const isLetter = pageSize === "letter";
  const pageWidthMm = isLetter ? 215.9 : 210;
  const pageHeightMm = isLetter ? 279.4 : 297;
  const marginMm = 14;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = pageHeightMm - marginMm * 2;
  const renderWidthPx = Math.round((contentWidthMm * 96) / 25.4);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-99999px";
  iframe.style.top = "0";
  iframe.style.width = `${renderWidthPx}px`;
  iframe.style.height = "1200px";
  iframe.style.border = "0";
  iframe.style.background = "#FFFFFF";
  iframe.setAttribute("sandbox", "allow-same-origin");
  document.body.appendChild(iframe);

  let fontCleanup: (() => void) | undefined;
  try {
    onProgress?.("Menata halaman dokumen...", 25);
    const idoc = iframe.contentDocument;
    if (!idoc) throw new Error("Tidak dapat menyiapkan pratinjau dokumen.");
    idoc.open();
    idoc.write(html);
    idoc.close();

    // Ensure body uses exact content width and white background with no stray outer margin
    idoc.body.style.margin = "0";
    idoc.body.style.padding = "0";
    idoc.body.style.maxWidth = "none";
    idoc.body.style.width = `${renderWidthPx}px`;
    idoc.body.style.background = "#FFFFFF";

    const fontInfo = await ensureHtmlFontsLoaded(idoc);
    fontCleanup = fontInfo.cleanup;
    if (fontInfo.fallbackFamilies.length > 0) {
      const currentFam = idoc.body.style.fontFamily || idoc.defaultView?.getComputedStyle(idoc.body).fontFamily || "";
      const suffix = fontInfo.fallbackFamilies.map((f) => `'${f.replace(/'/g, "\\'")}'`).join(", ");
      idoc.body.style.fontFamily = currentFam ? `${currentFam}, ${suffix}` : suffix;
    }

    await waitForAssets(idoc.body, idoc);
    const fullHeight = Math.max(100, idoc.body.scrollHeight);
    iframe.style.height = `${fullHeight}px`;

    // Render page-by-page slice so huge multi-MB HTML/Markdown documents never hit max canvas height limits
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: pageSize, compress: true });
    const sliceHeightCssPx = Math.max(100, Math.floor((contentHeightMm * renderWidthPx) / contentWidthMm));
    const totalPages = Math.max(1, Math.ceil(fullHeight / sliceHeightCssPx));

    for (let p = 0; p < totalPages; p++) {
      onProgress?.(`Menyusun halaman ${p + 1} dari ${totalPages}...`, 35 + ((p + 1) / totalPages) * 60);
      if (p > 0) doc.addPage();
      const srcY = p * sliceHeightCssPx;
      const srcH = Math.min(sliceHeightCssPx, fullHeight - srcY);
      const safeScale = Math.min(2, Math.max(1, Math.sqrt(6_000_000 / Math.max(1, renderWidthPx * srcH))));

      const pageCanvas = await html2canvas(idoc.body, {
        scale: safeScale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#FFFFFF",
        logging: false,
        x: 0,
        y: srcY,
        width: renderWidthPx,
        height: srcH,
        windowWidth: renderWidthPx,
        windowHeight: Math.min(fullHeight, srcH + 120),
      });

      const renderedHmm = (srcH * contentWidthMm) / renderWidthPx;
      doc.addImage(pageCanvas.toDataURL("image/jpeg", 0.95), "JPEG", marginMm, marginMm, contentWidthMm, renderedHmm, undefined, "FAST");
      pageCanvas.width = 0;
      pageCanvas.height = 0;
      if (p % 2 === 1) await new Promise((r) => setTimeout(r, 0));
    }

    return doc.output("blob");
  } finally {
    fontCleanup?.();
    iframe.remove();
  }
}

export async function extractPdfPagesText(
  bytes: ArrayBuffer,
  onProgress?: (current: number, total: number) => void
): Promise<Array<{ pageNumber: number; lines: string[]; text: string }>> {
  const task = pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const pdf = await task.promise;
  const pages: Array<{ pageNumber: number; lines: string[]; text: string }> = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress?.(p, pdf.numPages);
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lineMap = new Map<number, Array<{ x: number; str: string }>>();

    for (const item of content.items) {
      if (!("str" in item) || !item.str) continue;
      const y = Math.round(item.transform[5] / 3) * 3;
      const x = item.transform[4];
      const existing = lineMap.get(y) || [];
      existing.push({ x, str: item.str });
      lineMap.set(y, existing);
    }

    const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);
    const lines = sortedYs
      .map((y) => {
        const items = (lineMap.get(y) || []).sort((a, b) => a.x - b.x);
        return items.map((i) => i.str).join(" ").replace(/\s{2,}/g, " ").trim();
      })
      .filter(Boolean);

    pages.push({ pageNumber: p, lines, text: lines.join("\n") });
  }

  return pages;
}

export async function renderPdfPageToBlob(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 2,
  format: "png" | "jpg" | "webp" = "png",
  quality = 0.92,
  includeDataUrl = true
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const page = await pdf.getPage(pageNumber);
  const vpBase = page.getViewport({ scale: 1 });
  const maxPixels = 6_000_000;
  const requestedPixels = vpBase.width * vpBase.height * scale * scale;
  const safeScale =
    requestedPixels > maxPixels
      ? Math.max(0.75, scale * Math.sqrt(maxPixels / requestedPixels))
      : scale;
  const viewport = page.getViewport({ scale: safeScale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context tidak tersedia di browser.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;

    const mime = format === "jpg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
    const width = canvas.width;
    const height = canvas.height;
    const dataUrl = includeDataUrl ? canvas.toDataURL(mime, quality) : "";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Gagal merender halaman ke gambar."))),
        mime,
        quality
      );
    });

    return { blob, dataUrl, width, height };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}

export async function loadPdfDocument(bytes: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  return pdfjsLib.getDocument({
    data: new Uint8Array(bytes.slice(0)),
    fontExtraProperties: true,
  }).promise;
}

interface PositionedSpan {
  x: number;
  endX: number;
  y: number;
  height: number;
  str: string;
  bold: boolean;
  italic: boolean;
  fontSizePt: number;
  fontFamily?: string;
}

function groupSpansIntoCells(spans: PositionedSpan[]): PositionedSpan[][] {
  const sorted = [...spans].sort((a, b) => a.x - b.x);
  const cells: PositionedSpan[][] = [];
  for (const sp of sorted) {
    const prevCell = cells[cells.length - 1];
    if (!prevCell) {
      cells.push([sp]);
      continue;
    }
    const last = prevCell[prevCell.length - 1];
    const gap = sp.x - last.endX;
    // Column gap > 2.2× font size signals separate table/column cell
    if (gap > Math.max(18, sp.fontSizePt * 2.1)) {
      cells.push([sp]);
    } else {
      prevCell.push(sp);
    }
  }
  return cells;
}

// High-fidelity PDF -> Word (.docx)
// mode = "exact": 100% pixel-identical visual layout embedded edge-to-edge on matching Word page sizes
// mode = "editable": preserves real editable text, font sizes, bold/italic, column/table structure, and exact page size/orientation
export async function pdfToDocxFidelity(
  bytes: ArrayBuffer,
  mode: "exact" | "editable",
  onProgress?: (label: string, percent: number) => void
): Promise<{ blob: Blob; previewText: string; hasText: boolean }> {
  const pdf = await loadPdfDocument(bytes);

  if (mode === "exact") {
    const sections = [];
    const previewParts: string[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      onProgress?.(`Menyalin tampilan persis halaman ${p} dari ${pdf.numPages}...`, (p / pdf.numPages) * 85);
      const page = await pdf.getPage(p);
      const vp1 = page.getViewport({ scale: 1 });
      const exactScale = pdf.numPages > 12 ? 1.75 : 2.15;
      const { blob } = await renderPdfPageToBlob(pdf, p, exactScale, "png", 1, false);
      const imgBytes = new Uint8Array(await blob.arrayBuffer());

      // Exact Word TWIP dimensions (1 pt = 20 twips), zero margin so page is 1:1 with PDF
      const pageWTwip = Math.round(vp1.width * 20);
      const pageHTwip = Math.round(vp1.height * 20);
      const imgWPx = Math.round((vp1.width * 96) / 72);
      const imgHPx = Math.round((vp1.height * 96) / 72);

      sections.push({
        properties: {
          page: {
            size: { width: pageWTwip, height: pageHTwip },
            margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 },
          },
        },
        children: [
          new Paragraph({
            spacing: { before: 0, after: 0, line: 240 },
            children: [
              new ImageRun({
                type: "png",
                data: imgBytes,
                transformation: { width: imgWPx, height: imgHPx },
              }),
            ],
          }),
        ],
      });

      const txtContent = await page.getTextContent();
      const pageStr = txtContent.items.map((it) => ("str" in it ? it.str : "")).join(" ").trim();
      if (pageStr) previewParts.push(pageStr);
      page.cleanup();
      if (p % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    onProgress?.("Menyusun file Word (.docx) identik...", 94);
    const doc = new Document({ sections });
    const blob = await Packer.toBlob(doc);
    return {
      blob,
      previewText: previewParts.join("\n\n").slice(0, 800),
      hasText: previewParts.join("").trim().length > 0,
    };
  }

  // Editable layout-preserving mode
  const sections = [];
  const allFontSizes: number[] = [];
  const previewParts: string[] = [];
  let totalChars = 0;

  interface ParsedPage {
    widthPt: number;
    heightPt: number;
    rows: Array<{ y: number; cells: PositionedSpan[][] }>;
  }
  const parsedPages: ParsedPage[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress?.(`Menganalisis tata letak halaman ${p} dari ${pdf.numPages}...`, (p / pdf.numPages) * 65);
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    try {
      await page.getOperatorList();
    } catch {
      // ignore operator list errors on unusual PDFs; fall back to styles metadata
    }
    const styles = content.styles || {};

    const spans: PositionedSpan[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const fontSizePt = Math.max(6, Math.round(Math.hypot(item.transform[0], item.transform[1]) * 10) / 10) || 11;
      const styleInfo = styles[item.fontName];
      let realFontName = "";
      let objBold = false;
      let objItalic = false;
      try {
        if (page.commonObjs.has(item.fontName)) {
          const obj = page.commonObjs.get(item.fontName) as { name?: string; bold?: boolean; italic?: boolean } | undefined;
          if (obj?.name) realFontName = obj.name;
          if (obj?.bold) objBold = true;
          if (obj?.italic) objItalic = true;
        }
      } catch {
        // ignore missing commonObjs entry
      }
      const familyHint = `${realFontName} ${item.fontName} ${styleInfo?.fontFamily || ""}`.toLowerCase();
      const bold = objBold || /bold|black|heavy|demi|semibold/.test(familyHint);
      const italic = objItalic || /italic|oblique/.test(familyHint);
      const fontFamily =
        cleanPdfFontName(realFontName) ||
        cleanPdfFontName(item.fontName) ||
        cleanPdfFontName(styleInfo?.fontFamily) ||
        undefined;
      const x = item.transform[4];
      const y = item.transform[5];
      const w = item.width || item.str.length * fontSizePt * 0.5;
      allFontSizes.push(fontSizePt);
      totalChars += item.str.trim().length;
      spans.push({
        x,
        endX: x + w,
        y,
        height: item.height || fontSizePt,
        str: item.str,
        bold,
        italic,
        fontSizePt,
        fontFamily,
      });
    }

    // Group spans into visual horizontal lines by baseline Y tolerance
    const lines: Array<{ y: number; spans: PositionedSpan[] }> = [];
    spans.sort((a, b) => b.y - a.y || a.x - b.x);
    for (const sp of spans) {
      const existing = lines.find((l) => Math.abs(l.y - sp.y) <= Math.max(3, sp.fontSizePt * 0.4));
      if (existing) {
        existing.spans.push(sp);
      } else {
        lines.push({ y: sp.y, spans: [sp] });
      }
    }

    const rows = lines.map((line) => ({
      y: line.y,
      cells: groupSpansIntoCells(line.spans),
    }));

    previewParts.push(
      rows.map((r) => r.cells.map((c) => c.map((s) => s.str).join(" ").trim()).join("  |  ")).join("\n")
    );
    parsedPages.push({ widthPt: vp.width, heightPt: vp.height, rows });
    page.cleanup();
  }

  // Compute median body font size to distinguish headings cleanly
  allFontSizes.sort((a, b) => a - b);
  const bodySize = allFontSizes.length > 0 ? allFontSizes[Math.floor(allFontSizes.length / 2)] : 11;

  onProgress?.("Menyusun elemen Word (paragraf, gaya, & tabel)...", 82);

  for (let pIdx = 0; pIdx < parsedPages.length; pIdx++) {
    const pg = parsedPages[pIdx];
    const children: Array<Paragraph | Table> = [];
    const usableWidthPt = Math.max(200, pg.widthPt - 108);
    const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

    // Flush consecutive multi-cell rows with same column count into a real Word Table
    let r = 0;
    while (r < pg.rows.length) {
      const current = pg.rows[r];
      const nextY = r > 0 ? pg.rows[r - 1].y : pg.heightPt - 40;
      const gapPt = Math.max(0, nextY - current.y);
      const spaceBefore = Math.min(480, Math.max(0, Math.round((gapPt - bodySize * 1.15) * 14)));

      if (current.cells.length >= 2) {
        const tableRows: TableRow[] = [];
        const targetCols = current.cells.length;
        while (r < pg.rows.length && pg.rows[r].cells.length === targetCols) {
          const rowItem = pg.rows[r];
          tableRows.push(
            new TableRow({
              children: rowItem.cells.map((cellSpans) => {
                const maxPt =
                  cellSpans.length > 0
                    ? Math.max(...cellSpans.map((s) => s.fontSizePt))
                    : bodySize;
                return new TableCell({
                  width: { size: Math.round(100 / targetCols), type: WidthType.PERCENTAGE },
                  borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                  margins: { top: 20, bottom: 20, left: 40, right: 40 },
                  children: [
                    new Paragraph({
                      spacing: { after: 20 },
                      children:
                        cellSpans.length > 0
                          ? cellSpans.map(
                              (s, idx) =>
                                new TextRun({
                                  text: (idx > 0 ? " " : "") + s.str,
                                  bold: s.bold,
                                  italics: s.italic,
                                  size: Math.round(maxPt * 2),
                                  font: s.fontFamily || undefined,
                                })
                            )
                          : [new TextRun("")],
                    }),
                  ],
                });
              }),
            })
          );
          r++;
        }
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          })
        );
        continue;
      }

      const cellSpans = current.cells[0] || [];
      const firstX = cellSpans[0]?.x ?? 54;
      const indentLeft = Math.max(0, Math.min(Math.round((firstX - 54) * 20), Math.round(usableWidthPt * 12)));
      const maxPt = cellSpans.length > 0 ? Math.max(...cellSpans.map((s) => s.fontSizePt)) : bodySize;
      const isH1 = maxPt >= bodySize * 1.45;
      const isH2 = !isH1 && maxPt >= bodySize * 1.22;

      children.push(
        new Paragraph({
          heading: isH1 ? HeadingLevel.HEADING_1 : isH2 ? HeadingLevel.HEADING_2 : undefined,
          indent: indentLeft > 120 && !isH1 && !isH2 ? { left: indentLeft } : undefined,
          spacing: { before: spaceBefore, after: 40 },
          children: cellSpans.map(
            (s, idx) =>
              new TextRun({
                text: (idx > 0 ? " " : "") + s.str,
                bold: s.bold || isH1 || isH2,
                italics: s.italic,
                size: Math.round(s.fontSizePt * 2),
                font: s.fontFamily || undefined,
              })
          ),
        })
      );
      r++;
    }

    if (pIdx < parsedPages.length - 1 && children.length === 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    sections.push({
      properties: {
        page: {
          size: { width: Math.round(pg.widthPt * 20), height: Math.round(pg.heightPt * 20) },
          margin: { top: 720, right: 720, bottom: 720, left: 720 },
        },
      },
      children: children.length > 0 ? children : [new Paragraph("")],
    });
  }

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  return {
    blob,
    previewText: previewParts.join("\n\n").slice(0, 800),
    hasText: totalChars > 0,
  };
}

export async function extractDocxContent(bytes: ArrayBuffer): Promise<{ html: string; text: string; primaryFont?: string }> {
  const [htmlRes, textRes, primaryFont] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer: bytes.slice(0) }),
    mammoth.extractRawText({ arrayBuffer: bytes.slice(0) }),
    getPrimaryFontFromDocxBytes(bytes),
  ]);
  return { html: htmlRes.value, text: textRes.value, primaryFont };
}

export async function textToDocxBlob(text: string, title?: string): Promise<Blob> {
  const html = markdownToHtml(text, title || "Dokumen");
  return htmlToDocxBlob(html);
}

export async function multiSheetToDocxBlob(sheets: SheetData[], docTitle = "Data Excel"): Promise<Blob> {
  const border = { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" };
  const children: Array<Paragraph | Table> = [];

  for (let s = 0; s < sheets.length; s++) {
    const sheet = sheets[s];
    if (s > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(
      new Paragraph({
        text: sheets.length > 1 ? sheet.name : docTitle,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 160 },
      })
    );

    if (sheet.rows.length === 0) {
      children.push(new Paragraph("Tidak ada data pada sheet ini."));
      continue;
    }

    const colCount = Math.max(...sheet.rows.map((r) => r.length));
    const tableRows = sheet.rows.map(
      (row, rowIdx) =>
        new TableRow({
          tableHeader: rowIdx === 0,
          children: Array.from({ length: colCount }, (_, colIdx) => {
            const val = row[colIdx] === null || row[colIdx] === undefined ? "" : String(row[colIdx]);
            return new TableCell({
              shading:
                rowIdx === 0
                  ? { type: ShadingType.SOLID, fill: "F1F5F9", color: "auto" }
                  : undefined,
              borders: { top: border, bottom: border, left: border, right: border },
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: val, bold: rowIdx === 0, size: 18 })],
                }),
              ],
            });
          }),
        })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows,
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}

export async function rowsToDocxBlob(rows: unknown[][], title = "Data Tabel"): Promise<Blob> {
  return multiSheetToDocxBlob([{ name: title, rows }], title);
}

// Lossless tabular PDF export using jspdf-autotable — ZERO row cap, ZERO column cap, ZERO cell truncation!
export function multiSheetToPdfBlob(sheets: SheetData[], docTitle = "Laporan Data"): Blob {
  const maxCols = Math.max(
    1,
    ...sheets.flatMap((s) => s.rows.map((r) => r.length))
  );
  const orientation = maxCols > 6 ? "landscape" : "portrait";
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true });

  sheets.forEach((sheet, sIdx) => {
    if (sIdx > 0) doc.addPage("a4", orientation);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(sheets.length > 1 ? `${docTitle} — ${sheet.name}` : docTitle, 12, 14);

    if (sheet.rows.length === 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text("Tidak ada data pada sheet ini.", 12, 24);
      return;
    }

    const colCount = Math.max(...sheet.rows.map((r) => r.length));
    const headRow = Array.from({ length: colCount }, (_, i) =>
      sheet.rows[0][i] === null || sheet.rows[0][i] === undefined ? "" : String(sheet.rows[0][i])
    );
    const bodyRows = sheet.rows.slice(1).map((row) =>
      Array.from({ length: colCount }, (_, i) =>
        row[i] === null || row[i] === undefined ? "" : String(row[i])
      )
    );

    autoTable(doc, {
      startY: 19,
      head: [headRow],
      body: bodyRows,
      theme: "grid",
      margin: { top: 14, right: 10, bottom: 14, left: 10 },
      styles: {
        fontSize: maxCols > 12 ? 6.8 : maxCols > 7 ? 7.5 : 8.5,
        cellPadding: 2,
        overflow: "linebreak",
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: "bold",
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      horizontalPageBreak: maxCols > 10,
      horizontalPageBreakRepeat: 0,
      showHead: "everyPage",
    });
  });

  return doc.output("blob");
}

export function rowsToPdfBlob(rows: unknown[][], title = "Laporan Tabel"): Blob {
  return multiSheetToPdfBlob([{ name: title, rows }], title);
}

// Styled text/markdown PDF helper used by Translator export (keeps headings, bold, lists, tables!)
export async function textToPdfBlob(
  text: string,
  pageSize: "a4" | "letter" = "a4",
  title?: string
): Promise<Blob> {
  const md = title ? `# ${title}\n\n${text}` : text;
  const html = markdownToHtml(md, title || "Dokumen");
  return htmlToPdfFidelity(html, pageSize);
}

export async function textToPptxBlob(text: string, deckTitle = "Presentasi"): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.title = deckTitle;
  pptx.layout = "LAYOUT_16x9";

  const drafts = splitContentIntoSlides(text);
  const slidesToCreate = drafts.length > 0 ? drafts : [{ title: deckTitle, bullets: ["Tidak ada konten teks."] }];

  slidesToCreate.forEach((draft, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };

    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.12,
      fill: { color: "1D4ED8" },
      line: { type: "none" },
    });

    slide.addText(draft.title, {
      x: 0.7,
      y: 0.65,
      w: 8.6,
      h: 0.9,
      fontSize: idx === 0 ? 30 : 24,
      bold: true,
      color: "0F172A",
      fontFace: "Arial",
    });

    if (draft.bullets.length > 0) {
      slide.addText(
        draft.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.7,
          y: 1.75,
          w: 8.6,
          h: 3.3,
          fontSize: 16,
          color: "334155",
          fontFace: "Arial",
          valign: "top",
          paraSpaceAfter: 8,
        }
      );
    }

    slide.addText(`${idx + 1}`, {
      x: 8.8,
      y: 5.1,
      w: 0.6,
      h: 0.3,
      fontSize: 10,
      color: "94A3B8",
      align: "right",
      fontFace: "Arial",
    });
  });

  const result = await pptx.write({ outputType: "blob" });
  return result instanceof Blob ? result : new Blob([result as ArrayBuffer]);
}

export async function extractDocumentTextForTranslator(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    const pages = await extractPdfPagesText(buf);
    return pages.map((p) => p.text).filter(Boolean).join("\n\n");
  }
  if (name.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const { text } = await extractDocxContent(buf);
    return text;
  }
  return file.text();
}

export async function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Gagal membaca file sebagai base64."));
    reader.readAsDataURL(file);
  });
}
