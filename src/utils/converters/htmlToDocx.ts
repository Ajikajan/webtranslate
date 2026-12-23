import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { extractCssFontFamily } from "./fontLoader";

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  color?: string;
  href?: string;
  fontFamily?: string;
  fontSizeHalfPt?: number;
}

type ParagraphChild = TextRun | ExternalHyperlink | ImageRun;
type DocChild = Paragraph | Table;

function normalizeHexColor(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgbMatch) {
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
    return `${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`.toUpperCase();
  }
  return undefined;
}

function getAlignment(el: HTMLElement): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  const align = (el.style.textAlign || el.getAttribute("align") || "").toLowerCase();
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  if (align === "left") return AlignmentType.LEFT;
  return undefined;
}

function parseDataImage(src: string): { type: "png" | "jpg" | "gif" | "bmp"; data: Uint8Array } | null {
  const match = src.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,(.+)$/i);
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const type = rawExt === "jpeg" || rawExt === "jpg" ? "jpg" : rawExt === "gif" ? "gif" : rawExt === "bmp" ? "bmp" : "png";
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { type, data: bytes };
}

function parseCssFontSizeHalfPt(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  const ptMatch = trimmed.match(/^([\d.]+)\s*pt$/);
  if (ptMatch) {
    const val = parseFloat(ptMatch[1]);
    if (val > 0) return Math.max(12, Math.min(144, Math.round(val * 2)));
  }
  const pxMatch = trimmed.match(/^([\d.]+)\s*px$/);
  if (pxMatch) {
    const val = (parseFloat(pxMatch[1]) * 72) / 96;
    if (val > 0) return Math.max(12, Math.min(144, Math.round(val * 2)));
  }
  return undefined;
}

function readElementRunStyle(el: HTMLElement, base: RunStyle): RunStyle {
  const nextStyle: RunStyle = { ...base };
  const fontAttr = el.getAttribute("face");
  const cssFont = extractCssFontFamily(el.style.fontFamily || fontAttr);
  if (cssFont) nextStyle.fontFamily = cssFont;
  const sizeHalfPt = parseCssFontSizeHalfPt(el.style.fontSize);
  if (sizeHalfPt) nextStyle.fontSizeHalfPt = sizeHalfPt;
  const color = normalizeHexColor(el.style.color || el.getAttribute("color"));
  if (color) nextStyle.color = color;
  if (el.style.fontWeight === "bold" || Number(el.style.fontWeight) >= 600) nextStyle.bold = true;
  if (el.style.fontStyle === "italic") nextStyle.italics = true;
  if (el.style.textDecoration?.includes("underline")) nextStyle.underline = true;
  if (el.style.textDecoration?.includes("line-through")) nextStyle.strike = true;
  return nextStyle;
}

function makeTextRun(text: string, style: RunStyle): TextRun {
  return new TextRun({
    text,
    bold: style.bold,
    italics: style.italics,
    underline: style.underline ? {} : undefined,
    strike: style.strike,
    font: style.code ? "Courier New" : style.fontFamily,
    size: style.fontSizeHalfPt,
    shading: style.code ? { type: ShadingType.SOLID, fill: "F1F5F9", color: "auto" } : undefined,
    color: style.href ? "1D4ED8" : style.color,
  });
}

function collectInlineChildren(node: Node, style: RunStyle, out: ParagraphChild[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent || "";
    if (!raw) return;
    const text = style.code ? raw : raw.replace(/\s+/g, " ");
    if (!text) return;
    const run = makeTextRun(text, style);
    if (style.href && /^https?:\/\//i.test(style.href)) {
      out.push(new ExternalHyperlink({ link: style.href, children: [run] }));
    } else {
      out.push(run);
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "br") {
    out.push(new TextRun({ text: "", break: 1 }));
    return;
  }

  if (tag === "img") {
    const parsed = parseDataImage(el.getAttribute("src") || "");
    if (parsed) {
      const wAttr = Number(el.getAttribute("width")) || 320;
      const hAttr = Number(el.getAttribute("height")) || 200;
      const width = Math.max(24, Math.min(560, wAttr));
      const height = Math.max(24, Math.round((hAttr / Math.max(1, wAttr)) * width));
      out.push(
        new ImageRun({
          type: parsed.type,
          data: parsed.data,
          transformation: { width, height },
        })
      );
    }
    return;
  }

  let nextStyle: RunStyle = readElementRunStyle(el, style);
  if (tag === "strong" || tag === "b") nextStyle.bold = true;
  if (tag === "em" || tag === "i") nextStyle.italics = true;
  if (tag === "u") nextStyle.underline = true;
  if (tag === "s" || tag === "del" || tag === "strike") nextStyle.strike = true;
  if (tag === "code") nextStyle.code = true;
  if (tag === "a") {
    nextStyle.href = el.getAttribute("href") || undefined;
    nextStyle.underline = true;
  }

  for (const child of Array.from(el.childNodes)) {
    collectInlineChildren(child, nextStyle, out);
  }
}

function buildTable(tableEl: HTMLTableElement, inheritedStyle: RunStyle): Table | null {
  const rowEls = Array.from(tableEl.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr"));
  if (rowEls.length === 0) return null;

  const colCount = Math.max(
    1,
    ...rowEls.map((tr) =>
      Array.from(tr.querySelectorAll(":scope > th, :scope > td")).reduce(
        (sum, cell) => sum + (Number(cell.getAttribute("colspan")) || 1),
        0
      )
    )
  );
  const border = { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" };

  const tableRows = rowEls.map((tr, rIdx) => {
    const isHeaderRow = tr.parentElement?.tagName.toLowerCase() === "thead";
    const cellEls = Array.from(tr.querySelectorAll(":scope > th, :scope > td"));
    const cells = cellEls.map((cellEl) => {
      const htmlCell = cellEl as HTMLElement;
      const isTh = cellEl.tagName.toLowerCase() === "th" || isHeaderRow;
      const colSpan = Number(htmlCell.getAttribute("colspan")) || 1;
      const bgHex = normalizeHexColor(htmlCell.style.backgroundColor || htmlCell.getAttribute("bgcolor"));
      const cellParagraphs: Paragraph[] = [];
      const inlineChildren: ParagraphChild[] = [];
      collectInlineChildren(htmlCell, readElementRunStyle(htmlCell, { ...inheritedStyle, bold: isTh || inheritedStyle.bold }), inlineChildren);
      cellParagraphs.push(
        new Paragraph({
          alignment: getAlignment(htmlCell),
          children: inlineChildren.length > 0 ? inlineChildren : [new TextRun("")],
          spacing: { after: 40 },
        })
      );

      return new TableCell({
        columnSpan: colSpan > 1 ? colSpan : undefined,
        width: { size: Math.round((100 / colCount) * colSpan), type: WidthType.PERCENTAGE },
        shading: bgHex
          ? { type: ShadingType.SOLID, fill: bgHex, color: "auto" }
          : isTh
          ? { type: ShadingType.SOLID, fill: "F1F5F9", color: "auto" }
          : undefined,
        borders: { top: border, bottom: border, left: border, right: border },
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
        children: cellParagraphs,
      });
    });

    return new TableRow({
      tableHeader: isHeaderRow || rIdx === 0 && cellEls.every((c) => c.tagName.toLowerCase() === "th"),
      children: cells,
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: tableRows,
  });
}

function walkBlockNodes(parent: Node, out: DocChild[], listDepth = 0, ordered = false, inheritedStyle: RunStyle = {}): void {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || "").trim();
      if (txt) {
        out.push(new Paragraph({ children: [makeTextRun(txt, inheritedStyle)], spacing: { after: 100 } }));
      }
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "head" || tag === "meta" || tag === "title") continue;

    const elStyle = readElementRunStyle(el, inheritedStyle);

    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
      const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        h1: HeadingLevel.HEADING_1,
        h2: HeadingLevel.HEADING_2,
        h3: HeadingLevel.HEADING_3,
        h4: HeadingLevel.HEADING_4,
        h5: HeadingLevel.HEADING_5,
        h6: HeadingLevel.HEADING_6,
      };
      const children: ParagraphChild[] = [];
      collectInlineChildren(el, { ...elStyle, bold: true }, children);
      out.push(
        new Paragraph({
          heading: headingMap[tag],
          alignment: getAlignment(el),
          children: children.length > 0 ? children : [new TextRun("")],
          spacing: { before: tag === "h1" ? 240 : 180, after: 100 },
        })
      );
      continue;
    }

    if (tag === "table") {
      const table = buildTable(el as HTMLTableElement, elStyle);
      if (table) {
        out.push(table);
        out.push(new Paragraph({ text: "", spacing: { after: 100 } }));
      }
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      const isOrd = tag === "ol";
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() !== "li") continue;
        const liStyle = readElementRunStyle(li as HTMLElement, elStyle);
        const inlineChildren: ParagraphChild[] = [];
        const nestedLists: Element[] = [];
        for (const child of Array.from(li.childNodes)) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const ct = (child as HTMLElement).tagName.toLowerCase();
            if (ct === "ul" || ct === "ol") {
              nestedLists.push(child as Element);
              continue;
            }
          }
          collectInlineChildren(child, liStyle, inlineChildren);
        }
        out.push(
          new Paragraph({
            children: inlineChildren.length > 0 ? inlineChildren : [new TextRun("")],
            bullet: isOrd ? undefined : { level: Math.min(3, listDepth) },
            numbering: isOrd ? { reference: "default-numbering", level: Math.min(3, listDepth) } : undefined,
            spacing: { after: 60 },
          })
        );
        for (const nested of nestedLists) {
          walkBlockNodes({ childNodes: [nested] } as unknown as Node, out, listDepth + 1, nested.tagName.toLowerCase() === "ol", liStyle);
        }
      }
      continue;
    }

    if (tag === "pre") {
      const lines = (el.textContent || "").replace(/\r\n/g, "\n").split("\n");
      for (const line of lines) {
        out.push(
          new Paragraph({
            shading: { type: ShadingType.SOLID, fill: "F1F5F9", color: "auto" },
            children: [new TextRun({ text: line || " ", font: "Courier New", size: 18, color: "0F172A" })],
            spacing: { after: 20 },
          })
        );
      }
      out.push(new Paragraph({ text: "", spacing: { after: 100 } }));
      continue;
    }

    if (tag === "blockquote") {
      const children: ParagraphChild[] = [];
      collectInlineChildren(el, { ...elStyle, italics: true, color: elStyle.color || "475569" }, children);
      out.push(
        new Paragraph({
          indent: { left: 480 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 12, color: "CBD5E1", space: 10 },
          },
          children: children.length > 0 ? children : [new TextRun("")],
          spacing: { before: 80, after: 120 },
        })
      );
      continue;
    }

    if (tag === "hr") {
      out.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1", space: 6 } },
          text: "",
          spacing: { before: 120, after: 120 },
        })
      );
      continue;
    }

    if (tag === "div" || tag === "section" || tag === "article" || tag === "main" || tag === "body") {
      const hasBlockChild = Array.from(el.children).some((c) =>
        ["p", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol", "pre", "blockquote", "div", "section", "hr"].includes(
          c.tagName.toLowerCase()
        )
      );
      if (hasBlockChild) {
        walkBlockNodes(el, out, listDepth, ordered, elStyle);
        continue;
      }
    }

    const children: ParagraphChild[] = [];
    collectInlineChildren(el, elStyle, children);
    if (children.length > 0) {
      out.push(
        new Paragraph({
          alignment: getAlignment(el),
          children,
          spacing: { after: 110 },
        })
      );
    }
  }
}

export async function htmlToDocxBlob(html: string): Promise<Blob> {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, "text/html");
  // Extract default body font-family/size from <style> body { ... } rule if present
  let docBaseStyle: RunStyle = readElementRunStyle(parsed.body, {});
  const cssText = Array.from(parsed.querySelectorAll("style"))
    .map((s) => s.textContent || "")
    .join("\n");
  const bodyRule = cssText.match(/\bbody\s*\{([^}]*)\}/i);
  if (bodyRule) {
    const ffMatch = bodyRule[1].match(/font-family\s*:\s*([^;]+)/i);
    if (ffMatch && !docBaseStyle.fontFamily) {
      const ff = extractCssFontFamily(ffMatch[1]);
      if (ff) docBaseStyle.fontFamily = ff;
    }
    const fsMatch = bodyRule[1].match(/font-size\s*:\s*([^;]+)/i);
    if (fsMatch && !docBaseStyle.fontSizeHalfPt) {
      const sz = parseCssFontSizeHalfPt(fsMatch[1]);
      if (sz) docBaseStyle.fontSizeHalfPt = sz;
    }
  }
  const children: DocChild[] = [];
  walkBlockNodes(parsed.body, children, 0, false, docBaseStyle);

  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "default-numbering",
          levels: [0, 1, 2, 3].map((lvl) => ({
            level: lvl,
            format: "decimal",
            text: `%${lvl + 1}.`,
            alignment: AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 480 + lvl * 360, hanging: 240 } } },
          })),
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        children: children.length > 0 ? children : [new Paragraph("")],
      },
    ],
  });

  return Packer.toBlob(doc);
}
