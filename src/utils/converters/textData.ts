export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx <= 0) return filename;
  return filename.slice(0, idx);
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx < 0) return "";
  return filename.slice(idx + 1).toLowerCase();
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "hasil";
}

export function parsePageRanges(spec: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = spec.trim();
  if (!trimmed || trimmed.toLowerCase() === "all" || trimmed.toLowerCase() === "semua") {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const result: number[] = [];
  const seen = new Set<number>();
  const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Number(rangeMatch[1]));
      const end = Math.min(totalPages, Number(rangeMatch[2]));
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
      continue;
    }
    const single = Number(part);
    if (Number.isInteger(single) && single >= 1 && single <= totalPages && !seen.has(single)) {
      seen.add(single);
      result.push(single);
    }
  }

  return result;
}

export function detectCsvDelimiter(text: string): string {
  const firstLines = text.split(/\r?\n/).slice(0, 5).filter((l) => l.trim().length > 0);
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestScore = -1;

  for (const cand of candidates) {
    const counts = firstLines.map((line) => {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === cand) count++;
      }
      return count;
    });
    const total = counts.reduce((a, b) => a + b, 0);
    if (total > bestScore) {
      bestScore = total;
      best = cand;
    }
  }

  return best;
}

export function parseCsvRows(text: string, delimiter?: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  if (!clean.trim()) return [];
  const sep = delimiter || detectCsvDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === sep) {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== "") || r.length > 1);
}

export function escapeCsvCell(value: unknown, delimiter = ","): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(delimiter) || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function rowsToCsv(rows: unknown[][], delimiter = ","): string {
  return rows.map((row) => row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter)).join("\n");
}

export function rowsToJsonObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length === 0) return [];
  const headers = rows[0].map((h, i) => h.trim() || `kolom_${i + 1}`);
  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] ?? "";
    });
    return obj;
  });
}

function flattenObject(obj: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      Object.assign(out, flattenObject(val as Record<string, unknown>, fullKey));
    } else if (Array.isArray(val)) {
      out[fullKey] = val.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join("; ");
    } else {
      out[fullKey] = val;
    }
  }
  return out;
}

export function jsonToRows(data: unknown): string[][] {
  if (Array.isArray(data)) {
    if (data.length === 0) return [];
    if (typeof data[0] === "object" && data[0] !== null && !Array.isArray(data[0])) {
      const flattened: Record<string, unknown>[] = data.map((item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? flattenObject(item as Record<string, unknown>)
          : { nilai: item }
      );
      const headerSet = new Set<string>();
      flattened.forEach((obj) => Object.keys(obj).forEach((k) => headerSet.add(k)));
      const headers = Array.from(headerSet);
      return [
        headers,
        ...flattened.map((obj) =>
          headers.map((h) => (obj[h] === null || obj[h] === undefined ? "" : String(obj[h])))
        ),
      ];
    }
    return [["Nilai"], ...data.map((v) => [v === null || v === undefined ? "" : String(v)])];
  }

  if (data && typeof data === "object") {
    const flat = flattenObject(data as Record<string, unknown>);
    return [
      ["Kunci", "Nilai"],
      ...Object.entries(flat).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)]),
    ];
  }

  return [["Nilai"], [String(data ?? "")]];
}

export function rowsToMarkdownTable(rows: unknown[][]): string {
  if (rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalize = (row: unknown[]) =>
    Array.from({ length: colCount }, (_, i) =>
      String(row[i] ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ")
    );
  const header = normalize(rows[0]);
  const divider = Array.from({ length: colCount }, () => "---");
  const body = rows.slice(1).map(normalize);
  return [
    `| ${header.join(" | ")} |`,
    `| ${divider.join(" | ")} |`,
    ...body.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function rowsToHtmlTable(rows: unknown[][], title = "Data Tabel"): string {
  if (rows.length === 0) {
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><p>Tidak ada data.</p></body></html>`;
  }
  const colCount = Math.max(...rows.map((r) => r.length));
  const head = Array.from({ length: colCount }, (_, i) => `<th>${escapeHtml(String(rows[0][i] ?? ""))}</th>`).join("");
  const body = rows
    .slice(1)
    .map(
      (r) =>
        `<tr>${Array.from({ length: colCount }, (_, i) => `<td>${escapeHtml(String(r[i] ?? ""))}</td>`).join("")}</tr>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; }
    h1 { font-size: 20px; margin-bottom: 16px; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <table>
    <thead><tr>${head}</tr></thead>
    <tbody>
${body}
    </tbody>
  </table>
</body>
</html>`;
}

function formatYamlScalar(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const str = String(value);
  if (str === "" || /[:#\n\r\t{}[\],&*!|>'"%@`]|^\s|\s$/.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}

export function jsonToYaml(value: unknown, indent = 0): string {
  const pad = "  ".repeat(indent);
  if (value === null || value === undefined || typeof value !== "object") {
    return formatYamlScalar(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return value
      .map((item) => {
        if (item && typeof item === "object") {
          const inner = jsonToYaml(item, indent + 1);
          if (Array.isArray(item)) {
            return `${pad}-\n${inner}`;
          }
          const lines = inner.split("\n");
          return `${pad}- ${lines[0].trimStart()}${lines.length > 1 ? "\n" + lines.slice(1).join("\n") : ""}`;
        }
        return `${pad}- ${formatYamlScalar(item)}`;
      })
      .join("\n");
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  return entries
    .map(([k, v]) => {
      const safeKey = /[:#\s]/.test(k) ? JSON.stringify(k) : k;
      if (v && typeof v === "object") {
        const inner = jsonToYaml(v, indent + 1);
        if (inner === "[]" || inner === "{}") return `${pad}${safeKey}: ${inner}`;
        return `${pad}${safeKey}:\n${inner}`;
      }
      return `${pad}${safeKey}: ${formatYamlScalar(v)}`;
    })
    .join("\n");
}

function parseYamlScalar(raw: string): unknown {
  const val = raw.trim();
  if (val === "true") return true;
  if (val === "false") return false;
  if (val === "null" || val === "~" || val === "") return null;
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    try {
      return val.startsWith('"') ? JSON.parse(val) : val.slice(1, -1);
    } catch {
      return val.slice(1, -1);
    }
  }
  return val;
}

export function yamlToJson(yamlText: string): unknown {
  const lines = yamlText
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));
  if (lines.length === 0) return {};

  const isArrayRoot = lines[0].trimStart().startsWith("- ");
  const parseBlock = (startIdx: number, minIndent: number, asArray: boolean): [unknown, number] => {
    const arr: unknown[] = [];
    const obj: Record<string, unknown> = {};
    let i = startIdx;

    while (i < lines.length) {
      const line = lines[i];
      const indent = line.length - line.trimStart().length;
      if (indent < minIndent) break;
      const content = line.trim();

      if (asArray) {
        if (!content.startsWith("- ")) break;
        const afterDash = content.slice(2).trim();
        const colonIdx = afterDash.indexOf(":");
        if (colonIdx > 0 && !afterDash.startsWith('"') && !afterDash.startsWith("'")) {
          const itemObj: Record<string, unknown> = {};
          const k = afterDash.slice(0, colonIdx).trim();
          const v = afterDash.slice(colonIdx + 1).trim();
          if (v === "") {
            const nextLine = lines[i + 1];
            const nextIndent = nextLine ? nextLine.length - nextLine.trimStart().length : -1;
            if (nextLine && nextIndent > indent) {
              const [child, nextIdx] = parseBlock(i + 1, nextIndent, nextLine.trimStart().startsWith("- "));
              itemObj[k] = child;
              i = nextIdx;
            } else {
              itemObj[k] = null;
              i++;
            }
          } else {
            itemObj[k] = parseYamlScalar(v);
            i++;
          }
          while (i < lines.length) {
            const sub = lines[i];
            const subIndent = sub.length - sub.trimStart().length;
            if (subIndent <= indent || sub.trimStart().startsWith("- ")) break;
            const subTrim = sub.trim();
            const subColon = subTrim.indexOf(":");
            if (subColon > 0) {
              const sk = subTrim.slice(0, subColon).trim();
              const sv = subTrim.slice(subColon + 1).trim();
              if (sv === "") {
                const nl = lines[i + 1];
                const ni = nl ? nl.length - nl.trimStart().length : -1;
                if (nl && ni > subIndent) {
                  const [child, nextIdx] = parseBlock(i + 1, ni, nl.trimStart().startsWith("- "));
                  itemObj[sk] = child;
                  i = nextIdx;
                } else {
                  itemObj[sk] = null;
                  i++;
                }
              } else {
                itemObj[sk] = parseYamlScalar(sv);
                i++;
              }
            } else {
              i++;
            }
          }
          arr.push(itemObj);
        } else {
          arr.push(parseYamlScalar(afterDash));
          i++;
        }
      } else {
        const colonIdx = content.indexOf(":");
        if (colonIdx === -1) {
          i++;
          continue;
        }
        const key = content.slice(0, colonIdx).trim().replace(/^["']|["']$/g, "");
        const val = content.slice(colonIdx + 1).trim();
        if (val === "") {
          const nextLine = lines[i + 1];
          const nextIndent = nextLine ? nextLine.length - nextLine.trimStart().length : -1;
          if (nextLine && nextIndent > indent) {
            const [child, nextIdx] = parseBlock(i + 1, nextIndent, nextLine.trimStart().startsWith("- "));
            obj[key] = child;
            i = nextIdx;
          } else {
            obj[key] = null;
            i++;
          }
        } else {
          obj[key] = parseYamlScalar(val);
          i++;
        }
      }
    }

    return [asArray ? arr : obj, i];
  };

  return parseBlock(0, 0, isArrayRoot)[0];
}

function sanitizeXmlTag(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  return /^[a-zA-Z_]/.test(cleaned) ? cleaned : `item_${cleaned}`;
}

export function jsonToXml(value: unknown, rootName = "root"): string {
  const build = (val: unknown, tag: string, indent: number): string => {
    const pad = "  ".repeat(indent);
    const safeTag = sanitizeXmlTag(tag);
    if (val === null || val === undefined) return `${pad}<${safeTag} />`;
    if (typeof val !== "object") {
      return `${pad}<${safeTag}>${escapeHtml(String(val))}</${safeTag}>`;
    }
    if (Array.isArray(val)) {
      const inner = val.map((item) => build(item, "item", indent + 1)).join("\n");
      return `${pad}<${safeTag}>\n${inner}\n${pad}</${safeTag}>`;
    }
    const entries = Object.entries(val as Record<string, unknown>);
    const inner = entries.map(([k, v]) => build(v, k, indent + 1)).join("\n");
    return `${pad}<${safeTag}>\n${inner}\n${pad}</${safeTag}>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${build(value, rootName, 0)}`;
}

export function xmlToJsonSimple(xml: string): unknown {
  const cleaned = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();

  const tagRegex = /<(\/)?([a-zA-Z0-9_.:-]+)(?:\s[^>]*)?(\/)?>|([^<]+)/g;
  const stack: Array<{ tag: string; value: Record<string, unknown>; text: string; hasChildren: boolean }> = [
    { tag: "__root__", value: {}, text: "", hasChildren: false },
  ];

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(cleaned)) !== null) {
    const [, isClose, tagName, isSelfClose, textNode] = match;
    if (textNode !== undefined) {
      const trimmed = textNode.trim();
      if (trimmed) stack[stack.length - 1].text += trimmed;
      continue;
    }
    if (isSelfClose) {
      const parent = stack[stack.length - 1];
      parent.hasChildren = true;
      assignXmlChild(parent.value, tagName, null);
      continue;
    }
    if (!isClose) {
      stack.push({ tag: tagName, value: {}, text: "", hasChildren: false });
    } else {
      const node = stack.pop();
      if (!node || stack.length === 0) break;
      const parent = stack[stack.length - 1];
      parent.hasChildren = true;
      const nodeValue = node.hasChildren ? node.value : decodeXmlEntities(node.text);
      assignXmlChild(parent.value, node.tag, nodeValue);
    }
  }

  return stack[0].value;
}

function assignXmlChild(parent: Record<string, unknown>, tag: string, val: unknown): void {
  if (tag in parent) {
    if (Array.isArray(parent[tag])) {
      (parent[tag] as unknown[]).push(val);
    } else {
      parent[tag] = [parent[tag], val];
    }
  } else {
    parent[tag] = val;
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export function htmlToMarkdown(html: string): string {
  let md = html;
  md = md.replace(/<script[\s\S]*?<\/script>/gi, "");
  md = md.replace(/<style[\s\S]*?<\/style>/gi, "");
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n\n");
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n\n");
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n\n");
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, "\n#### $1\n\n");
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, "**$1**");
  md = md.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, "**$1**");
  md = md.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, "*$1*");
  md = md.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, "*$1*");
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`");
  md = md.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)");
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n");
  md = md.replace(/<br\s*\/?>/gi, "\n");
  md = md.replace(/<\/p>/gi, "\n\n");
  md = md.replace(/<\/div>/gi, "\n");
  md = md.replace(/<[^>]+>/g, "");
  md = decodeXmlEntities(md);
  return md.replace(/\n{3,}/g, "\n\n").trim();
}

export function markdownToPlainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z]*\n?/g, "").replace(/```/g, ""))
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/_(.*?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/^\s*>\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface SlideDraft {
  title: string;
  bullets: string[];
}

export function splitContentIntoSlides(text: string): SlideDraft[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  // Prefer explicit --- slide separators if present
  if (/^---\s*$/m.test(clean)) {
    return clean
      .split(/^---\s*$/m)
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map((chunk, idx) => {
        const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
        const title = lines[0]?.replace(/^#{1,6}\s+/, "") || `Slide ${idx + 1}`;
        const bullets = lines.slice(1).map((l) => l.replace(/^[-*•]\s+/, ""));
        return { title, bullets };
      });
  }

  // Otherwise split by markdown headings
  if (/^#{1,3}\s+/m.test(clean)) {
    const sections = clean.split(/(?=^#{1,3}\s+)/m).map((s) => s.trim()).filter(Boolean);
    return sections.map((sec, idx) => {
      const lines = sec.split("\n").map((l) => l.trim()).filter(Boolean);
      const title = lines[0]?.replace(/^#{1,3}\s+/, "") || `Slide ${idx + 1}`;
      const bullets = lines.slice(1).map((l) => l.replace(/^[-*•]\s+/, ""));
      return { title, bullets };
    });
  }

  // Fallback: chunk paragraphs every ~5 lines
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);
  const slides: SlideDraft[] = [];
  for (let i = 0; i < lines.length; i += 6) {
    const slice = lines.slice(i, i + 6);
    slides.push({
      title: slice[0].slice(0, 72),
      bullets: slice.slice(1),
    });
  }
  return slides;
}
