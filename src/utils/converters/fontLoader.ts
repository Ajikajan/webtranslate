import JSZip from "jszip";

export interface FontFallbackSpec {
  googleFamily?: string;
  metricTwin?: string;
  generic?: "serif" | "sans-serif" | "monospace" | "cursive" | "fantasy";
}

const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "-apple-system",
  "blinkmacsystemfont",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "inherit",
  "initial",
  "unset",
  "revert",
  "normal",
  "none",
]);

// Metric-compatible & close visual equivalents on Google Fonts for proprietary OS / Office fonts
const OFFICE_FONT_TWINS: Record<string, { twin: string; generic: "serif" | "sans-serif" | "monospace" | "cursive" }> = {
  calibri: { twin: "Carlito", generic: "sans-serif" },
  "calibri light": { twin: "Carlito", generic: "sans-serif" },
  cambria: { twin: "Caladea", generic: "serif" },
  "cambria math": { twin: "STIX Two Text", generic: "serif" },
  "times new roman": { twin: "Tinos", generic: "serif" },
  times: { twin: "Tinos", generic: "serif" },
  arial: { twin: "Arimo", generic: "sans-serif" },
  "arial narrow": { twin: "Barlow Condensed", generic: "sans-serif" },
  "arial black": { twin: "Anton", generic: "sans-serif" },
  "arial unicode ms": { twin: "Noto Sans", generic: "sans-serif" },
  helvetica: { twin: "Arimo", generic: "sans-serif" },
  "helvetica neue": { twin: "Inter", generic: "sans-serif" },
  "courier new": { twin: "Cousine", generic: "monospace" },
  courier: { twin: "Cousine", generic: "monospace" },
  georgia: { twin: "Gelasio", generic: "serif" },
  "comic sans ms": { twin: "Comic Neue", generic: "cursive" },
  "segoe ui": { twin: "Inter", generic: "sans-serif" },
  aptos: { twin: "Inter", generic: "sans-serif" },
  "aptos display": { twin: "Inter", generic: "sans-serif" },
  "aptos narrow": { twin: "Barlow Condensed", generic: "sans-serif" },
  "aptos serif": { twin: "Source Serif 4", generic: "serif" },
  "aptos mono": { twin: "JetBrains Mono", generic: "monospace" },
  "segoe ui light": { twin: "Inter", generic: "sans-serif" },
  "segoe ui semibold": { twin: "Inter", generic: "sans-serif" },
  "segoe ui symbol": { twin: "Noto Sans Symbols", generic: "sans-serif" },
  "segoe print": { twin: "Kalam", generic: "cursive" },
  "segoe script": { twin: "Dancing Script", generic: "cursive" },
  "ink free": { twin: "Kalam", generic: "cursive" },
  "bahnschrift": { twin: "Barlow", generic: "sans-serif" },
  "gadugi": { twin: "Noto Sans", generic: "sans-serif" },
  "ebrima": { twin: "Noto Sans", generic: "sans-serif" },
  "leelawadee ui": { twin: "Noto Sans Thai", generic: "sans-serif" },
  "sylfaen": { twin: "Noto Serif", generic: "serif" },
  "baskerville old face": { twin: "Libre Baskerville", generic: "serif" },
  "bell mt": { twin: "EB Garamond", generic: "serif" },
  "californian fb": { twin: "EB Garamond", generic: "serif" },
  "cooper black": { twin: "Fredoka", generic: "sans-serif" },
  "goudy old style": { twin: "EB Garamond", generic: "serif" },
  "lucida bright": { twin: "Lora", generic: "serif" },
  "lucida fax": { twin: "Roboto Slab", generic: "serif" },
  "centaur": { twin: "EB Garamond", generic: "serif" },
  "pristina": { twin: "Kalam", generic: "cursive" },
  "kristen itc": { twin: "Patrick Hand", generic: "cursive" },
  "bradley hand itc": { twin: "Caveat", generic: "cursive" },
  "bradley hand": { twin: "Caveat", generic: "cursive" },
  "chalkboard": { twin: "Patrick Hand", generic: "cursive" },
  "chalkboard se": { twin: "Patrick Hand", generic: "cursive" },
  "marker felt": { twin: "Permanent Marker", generic: "cursive" },
  "noteworthy": { twin: "Kalam", generic: "cursive" },
  "vivaldi": { twin: "Great Vibes", generic: "cursive" },
  "edwardian script itc": { twin: "Great Vibes", generic: "cursive" },
  "french script mt": { twin: "Great Vibes", generic: "cursive" },
  "freestyle script": { twin: "Dancing Script", generic: "cursive" },
  "snell roundhand": { twin: "Great Vibes", generic: "cursive" },
  "zapfino": { twin: "Great Vibes", generic: "cursive" },
  "old english text mt": { twin: "UnifrakturMaguntia", generic: "serif" },
  "american typewriter": { twin: "Special Elite", generic: "monospace" },
  "sf pro": { twin: "Inter", generic: "sans-serif" },
  "sf pro text": { twin: "Inter", generic: "sans-serif" },
  "sf pro display": { twin: "Inter", generic: "sans-serif" },
  "san francisco": { twin: "Inter", generic: "sans-serif" },
  "sf mono": { twin: "JetBrains Mono", generic: "monospace" },
  "new york": { twin: "Newsreader", generic: "serif" },
  "gotham": { twin: "Montserrat", generic: "sans-serif" },
  "proxima nova": { twin: "Plus Jakarta Sans", generic: "sans-serif" },
  "brandon grotesque": { twin: "Josefin Sans", generic: "sans-serif" },
  "circular": { twin: "DM Sans", generic: "sans-serif" },
  "circular std": { twin: "DM Sans", generic: "sans-serif" },
  "product sans": { twin: "Plus Jakarta Sans", generic: "sans-serif" },
  "google sans": { twin: "Plus Jakarta Sans", generic: "sans-serif" },
  "gilroy": { twin: "Plus Jakarta Sans", generic: "sans-serif" },
  "sofia pro": { twin: "Nunito Sans", generic: "sans-serif" },
  "museo sans": { twin: "Nunito Sans", generic: "sans-serif" },
  "museo": { twin: "Arvo", generic: "serif" },
  "din": { twin: "Barlow", generic: "sans-serif" },
  "din pro": { twin: "Barlow", generic: "sans-serif" },
  "univers": { twin: "Inter", generic: "sans-serif" },
  "frutiger": { twin: "Source Sans 3", generic: "sans-serif" },
  "myriad": { twin: "Source Sans 3", generic: "sans-serif" },
  "minion": { twin: "Crimson Pro", generic: "serif" },
  "adobe garamond pro": { twin: "EB Garamond", generic: "serif" },
  "adobe caslon pro": { twin: "Libre Caslon Text", generic: "serif" },
  "georgia pro": { twin: "Gelasio", generic: "serif" },
  "verdana pro": { twin: "Noto Sans", generic: "sans-serif" },
  "franklin gothic book": { twin: "Libre Franklin", generic: "sans-serif" },
  "franklin gothic demi": { twin: "Libre Franklin", generic: "sans-serif" },
  "franklin gothic heavy": { twin: "Libre Franklin", generic: "sans-serif" },
  tahoma: { twin: "Noto Sans", generic: "sans-serif" },
  verdana: { twin: "Noto Sans", generic: "sans-serif" },
  garamond: { twin: "EB Garamond", generic: "serif" },
  "palatino linotype": { twin: "EB Garamond", generic: "serif" },
  palatino: { twin: "EB Garamond", generic: "serif" },
  "book antiqua": { twin: "EB Garamond", generic: "serif" },
  "bookman old style": { twin: "Libre Baskerville", generic: "serif" },
  "trebuchet ms": { twin: "Fira Sans", generic: "sans-serif" },
  "century gothic": { twin: "Questrial", generic: "sans-serif" },
  "century schoolbook": { twin: "EB Garamond", generic: "serif" },
  century: { twin: "EB Garamond", generic: "serif" },
  consolas: { twin: "Inconsolata", generic: "monospace" },
  "lucida console": { twin: "Inconsolata", generic: "monospace" },
  monaco: { twin: "JetBrains Mono", generic: "monospace" },
  menlo: { twin: "JetBrains Mono", generic: "monospace" },
  "lucida sans unicode": { twin: "Noto Sans", generic: "sans-serif" },
  "lucida grande": { twin: "Noto Sans", generic: "sans-serif" },
  "lucida sans": { twin: "Noto Sans", generic: "sans-serif" },
  impact: { twin: "Anton", generic: "sans-serif" },
  "franklin gothic medium": { twin: "Libre Franklin", generic: "sans-serif" },
  "franklin gothic": { twin: "Libre Franklin", generic: "sans-serif" },
  rockwell: { twin: "Arvo", generic: "serif" },
  baskerville: { twin: "Libre Baskerville", generic: "serif" },
  didot: { twin: "Bodoni Moda", generic: "serif" },
  "bodoni mt": { twin: "Bodoni Moda", generic: "serif" },
  "brush script mt": { twin: "Dancing Script", generic: "cursive" },
  "script mt bold": { twin: "Pacifico", generic: "cursive" },
  "lucida calligraphy": { twin: "Great Vibes", generic: "cursive" },
  "monotype corsiva": { twin: "Italianno", generic: "cursive" },
  copperplate: { twin: "Cinzel", generic: "serif" },
  "copperplate gothic bold": { twin: "Cinzel", generic: "serif" },
  papyrus: { twin: "Uncial Antiqua", generic: "serif" },
  perpetua: { twin: "Crimson Pro", generic: "serif" },
  constantia: { twin: "Crimson Pro", generic: "serif" },
  corbel: { twin: "Source Sans 3", generic: "sans-serif" },
  candara: { twin: "Source Sans 3", generic: "sans-serif" },
  "gill sans": { twin: "Lato", generic: "sans-serif" },
  "gill sans mt": { twin: "Lato", generic: "sans-serif" },
  "tw cen mt": { twin: "Lato", generic: "sans-serif" },
  optima: { twin: "Bellefair", generic: "sans-serif" },
  futura: { twin: "Jost", generic: "sans-serif" },
  avenir: { twin: "Nunito Sans", generic: "sans-serif" },
  "avenir next": { twin: "Nunito Sans", generic: "sans-serif" },
  "myriad pro": { twin: "Source Sans 3", generic: "sans-serif" },
  "minion pro": { twin: "Crimson Pro", generic: "serif" },
  sabon: { twin: "EB Garamond", generic: "serif" },
  "agency fb": { twin: "Oswald", generic: "sans-serif" },
  "berlin sans fb": { twin: "Nunito", generic: "sans-serif" },
  "news gothic mt": { twin: "Roboto", generic: "sans-serif" },
  "dejavu sans": { twin: "Noto Sans", generic: "sans-serif" },
  "dejavu serif": { twin: "Noto Serif", generic: "serif" },
  "dejavu sans mono": { twin: "JetBrains Mono", generic: "monospace" },
  "liberation sans": { twin: "Arimo", generic: "sans-serif" },
  "liberation serif": { twin: "Tinos", generic: "serif" },
  "liberation mono": { twin: "Cousine", generic: "monospace" },
  "yu gothic": { twin: "Noto Sans JP", generic: "sans-serif" },
  meiryo: { twin: "Noto Sans JP", generic: "sans-serif" },
  "ms gothic": { twin: "Noto Sans JP", generic: "sans-serif" },
  "ms mincho": { twin: "Noto Serif JP", generic: "serif" },
  "microsoft yahei": { twin: "Noto Sans SC", generic: "sans-serif" },
  simsun: { twin: "Noto Serif SC", generic: "serif" },
  simhei: { twin: "Noto Sans SC", generic: "sans-serif" },
  "malgun gothic": { twin: "Noto Sans KR", generic: "sans-serif" },
  "traditional arabic": { twin: "Noto Naskh Arabic", generic: "serif" },
  "simplified arabic": { twin: "Noto Sans Arabic", generic: "sans-serif" },
  "sakkal majalla": { twin: "Noto Sans Arabic", generic: "sans-serif" },
  "angsana new": { twin: "Noto Serif Thai", generic: "serif" },
  "cordia new": { twin: "Noto Sans Thai", generic: "sans-serif" },
  "nirmala ui": { twin: "Noto Sans Devanagari", generic: "sans-serif" },
  mangal: { twin: "Noto Sans Devanagari", generic: "sans-serif" },
  symbol: { twin: "Noto Sans Symbols", generic: "sans-serif" },
};

const PDF_FONT_ALIASES: Record<string, string> = {
  timesnewroman: "Times New Roman",
  "times-roman": "Times New Roman",
  timesroman: "Times New Roman",
  times: "Times New Roman",
  arial: "Arial",
  arialmt: "Arial",
  arialnarrow: "Arial Narrow",
  arialblack: "Arial Black",
  helvetica: "Helvetica",
  helveticaneue: "Helvetica Neue",
  couriernew: "Courier New",
  courier: "Courier",
  comicsansms: "Comic Sans MS",
  palatinolinotype: "Palatino Linotype",
  bookantiqua: "Book Antiqua",
  bookmanoldstyle: "Bookman Old Style",
  centurygothic: "Century Gothic",
  centuryschoolbook: "Century Schoolbook",
  trebuchetms: "Trebuchet MS",
  segoeui: "Segoe UI",
  franklingothicmedium: "Franklin Gothic Medium",
  lucidasansunicode: "Lucida Sans Unicode",
  lucidaconsole: "Lucida Console",
  lucidagrande: "Lucida Grande",
  dejavusans: "DejaVu Sans",
  dejavuserif: "DejaVu Serif",
  dejavusansmono: "DejaVu Sans Mono",
  liberationsans: "Liberation Sans",
  liberationserif: "Liberation Serif",
  liberationmono: "Liberation Mono",
  plusjakartasans: "Plus Jakarta Sans",
  opensans: "Open Sans",
  playfairdisplay: "Playfair Display",
  dmsans: "DM Sans",
  notosans: "Noto Sans",
  notoserif: "Noto Serif",
  sourcesanspro: "Source Sans 3",
  sourcesans3: "Source Sans 3",
  sourceserifpro: "Source Serif 4",
  sourceserif4: "Source Serif 4",
  jetbrainsmono: "JetBrains Mono",
  firacode: "Fira Code",
  firasans: "Fira Sans",
  worksans: "Work Sans",
  spacegrotesk: "Space Grotesk",
  ibmplexsans: "IBM Plex Sans",
  ibmplexserif: "IBM Plex Serif",
  ibmplexmono: "IBM Plex Mono",
  ptserif: "PT Serif",
  ptsans: "PT Sans",
  librebaskerville: "Libre Baskerville",
  ebgaramond: "EB Garamond",
  crimsonpro: "Crimson Pro",
  nunitosans: "Nunito Sans",
  myriadpro: "Myriad Pro",
  minionpro: "Minion Pro",
  gillsans: "Gill Sans",
  gillsansmt: "Gill Sans MT",
  bebasneue: "Bebas Neue",
  greatvibes: "Great Vibes",
  dancingscript: "Dancing Script",
  robotoslab: "Roboto Slab",
  robotomono: "Roboto Mono",
  robotocondensed: "Roboto Condensed",
  merriweathersans: "Merriweather Sans",
};

export function cleanFontNameToken(raw: string): string {
  return raw.trim().replace(/^['"]+|['"]+$/g, "").replace(/\s+/g, " ");
}

export function cleanPdfFontName(rawName: string | null | undefined): string {
  if (!rawName) return "";
  let name = cleanFontNameToken(rawName);
  if (!name) return "";

  // Reject internal PDF.js synthetic font ids like g_d0_f1, F1, TT0, T1_0
  if (/^(g_d\d+_f\d+|f\d+|t\d+(_\d+)?|tt\d+|c\d+_\d+)$/i.test(name)) {
    return "";
  }
  if (GENERIC_FAMILIES.has(name.toLowerCase())) {
    return "";
  }

  // Strip 6-letter uppercase subset prefix (e.g. ABCDEF+TimesNewRomanPSMT)
  name = name.replace(/^[A-Z]{6}\+/, "");

  // Strip comma/hyphen/underscore style & subset suffixes
  name = name
    .replace(/[,_-](bolditalic|boldoblique|semibolditalic|extrabolditalic|mediumitalic|lightitalic|thinitalic|blackitalic|heavyitalic|regular|roman|book|normal|medium|semibold|demibold|demi|extrabold|ultrabold|bold|italic|oblique|light|ultralight|extralight|thin|black|heavy|condensed|compressed|narrow|extended|expanded|mt|psmt|ps|std|pro|lt|ot|vf|var)$/gi, "")
    .replace(/PS-(BoldItalic|Bold|Italic|Oblique)?(MT)?$/i, "")
    .replace(/PSMT$/i, "")
    .replace(/(BoldItalic|BoldOblique|SemiBold|ExtraBold|DemiBold|MediumItalic|Bold|Italic|Oblique|Regular|Light)(MT)?$/i, "")
    .replace(/MT$/i, "")
    .replace(/[,_-]+$/, "")
    .trim();

  if (!name) return "";

  const compactKey = name.toLowerCase().replace(/[\s_-]+/g, "");
  if (PDF_FONT_ALIASES[compactKey]) {
    return PDF_FONT_ALIASES[compactKey];
  }

  // Replace underscores with spaces, then expand CamelCase if there are no spaces yet
  name = name.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (!name.includes(" ") && /[a-z][A-Z]/.test(name)) {
    name = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  }

  // Re-check alias table after normalization
  const lower = name.toLowerCase();
  if (GENERIC_FAMILIES.has(lower)) return "";
  return name;
}

export function deobfuscateOdttf(data: Uint8Array, fontKeyGuid?: string | null): Uint8Array {
  const copy = new Uint8Array(data.length);
  copy.set(data);
  if (!fontKeyGuid) return copy;

  const trimmed = fontKeyGuid.replace(/[{}\-\s]/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(trimmed)) {
    return copy;
  }

  const keyBytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    keyBytes[15 - i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
  }
  const limit = Math.min(32, copy.length);
  for (let i = 0; i < limit; i++) {
    copy[i] ^= keyBytes[i % 16];
  }
  return copy;
}

function isUsableFontFamily(name: string): boolean {
  const clean = cleanFontNameToken(name);
  if (!clean || clean.length > 80) return false;
  if (clean.startsWith("+") || clean.startsWith("var(")) return false;
  if (GENERIC_FAMILIES.has(clean.toLowerCase())) return false;
  // Skip OOXML theme placeholder tokens like +mj-lt, +mn-lt
  if (/^\+(mj|mn)-[a-z]+$/i.test(clean)) return false;
  return true;
}

export function extractFontFamiliesFromDocxXml(xmlStrings: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const push = (raw: string | undefined) => {
    if (!raw) return;
    const clean = cleanFontNameToken(raw);
    if (!isUsableFontFamily(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  const patterns = [
    /\bw:(?:ascii|hAnsi|cs|eastAsia)="([^"]+)"/g,
    /\ba:(?:latin|ea|cs)\b[^>]*\btypeface="([^"]+)"/g,
    /<w:font\b[^>]*\bw:name="([^"]+)"/g,
  ];

  for (const xml of xmlStrings) {
    if (!xml) continue;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pattern.exec(xml)) !== null) {
        push(m[1]);
      }
    }
  }
  return result;
}

export function extractDocxThemeFontMap(themeXml?: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!themeXml) return map;

  const readGroup = (groupTag: "majorFont" | "minorFont", prefix: "major" | "minor") => {
    const groupMatch = themeXml.match(new RegExp(`<a:${groupTag}[\\s\\S]*?<\\/a:${groupTag}>`, "i"));
    if (!groupMatch) return;
    const block = groupMatch[0];
    const latin = block.match(/<a:latin\b[^>]*\btypeface="([^"]*)"/i)?.[1];
    const ea = block.match(/<a:ea\b[^>]*\btypeface="([^"]*)"/i)?.[1];
    const cs = block.match(/<a:cs\b[^>]*\btypeface="([^"]*)"/i)?.[1];
    if (latin && isUsableFontFamily(latin)) {
      const clean = cleanFontNameToken(latin);
      map[`${prefix}HAnsi`] = clean;
      map[`${prefix}Ascii`] = clean;
    }
    if (ea && isUsableFontFamily(ea)) map[`${prefix}EastAsia`] = cleanFontNameToken(ea);
    if (cs && isUsableFontFamily(cs)) map[`${prefix}Bidi`] = cleanFontNameToken(cs);
  };

  readGroup("majorFont", "major");
  readGroup("minorFont", "minor");
  return map;
}

function getXmlAttr(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
  return m?.[1];
}

function escapeXmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

// Ensures docx-preview@0.4.1 sees EVERY font declared in OOXML — including w:hAnsi, w:hAnsiTheme,
// w:eastAsiaTheme, w:cs, w:cstheme, and w:asciiTheme (which docx-preview partially ignores or leaves undefined).
export function patchDocxRFontsXml(
  xml: string,
  themeMap: Record<string, string>
): { xml: string; changed: boolean } {
  if (!xml || !xml.includes("rFonts")) return { xml, changed: false };
  let changed = false;

  const updated = xml.replace(/<w:rFonts\b([^>]*?)(\/?)>/g, (full, rawAttrs: string, selfClose: string) => {
    const ascii = getXmlAttr(rawAttrs, "w:ascii");
    const asciiTheme = getXmlAttr(rawAttrs, "w:asciiTheme");
    const hAnsi = getXmlAttr(rawAttrs, "w:hAnsi");
    const hAnsiTheme = getXmlAttr(rawAttrs, "w:hAnsiTheme");
    const eastAsia = getXmlAttr(rawAttrs, "w:eastAsia");
    const eastAsiaTheme = getXmlAttr(rawAttrs, "w:eastAsiaTheme");
    const cs = getXmlAttr(rawAttrs, "w:cs");
    const csTheme = getXmlAttr(rawAttrs, "w:cstheme") || getXmlAttr(rawAttrs, "w:csTheme");

    // Pick best literal font name if w:ascii is missing OR if w:asciiTheme is used (avoid undefined CSS vars)
    let resolved: string | undefined;
    if (ascii && isUsableFontFamily(ascii)) {
      return full;
    }
    if (asciiTheme && themeMap[asciiTheme]) {
      resolved = themeMap[asciiTheme];
    } else if (hAnsi && isUsableFontFamily(hAnsi)) {
      resolved = cleanFontNameToken(hAnsi);
    } else if (hAnsiTheme && themeMap[hAnsiTheme]) {
      resolved = themeMap[hAnsiTheme];
    } else if (eastAsia && isUsableFontFamily(eastAsia)) {
      resolved = cleanFontNameToken(eastAsia);
    } else if (eastAsiaTheme && themeMap[eastAsiaTheme]) {
      resolved = themeMap[eastAsiaTheme];
    } else if (cs && isUsableFontFamily(cs)) {
      resolved = cleanFontNameToken(cs);
    } else if (csTheme && themeMap[csTheme]) {
      resolved = themeMap[csTheme];
    }

    if (!resolved) return full;
    changed = true;
    // Strip w:asciiTheme so docx-preview uses the literal font-family instead of var(--docx-*-font)
    let nextAttrs = rawAttrs.replace(/\s+\bw:asciiTheme="[^"]*"/gi, "");
    if (/\bw:ascii="[^"]*"/i.test(nextAttrs)) {
      nextAttrs = nextAttrs.replace(/\bw:ascii="[^"]*"/i, `w:ascii="${escapeXmlAttr(resolved)}"`);
    } else {
      nextAttrs = ` w:ascii="${escapeXmlAttr(resolved)}"${nextAttrs}`;
    }
    return `<w:rFonts${nextAttrs}${selfClose}>`;
  });

  return { xml: updated, changed };
}

export function replaceDocxThemeFontVars(css: string, themeMap: Record<string, string>): string {
  if (!css || !css.includes("--docx-")) return css;
  return css.replace(/var\(--docx-([a-zA-Z]+)-font\)/g, (match, key: string) => {
    const mapped = themeMap[key];
    if (!mapped) return match;
    return `'${mapped.replace(/'/g, "\\'")}'`;
  });
}

function resolveFontFromRFontsBlock(block: string, themeMap: Record<string, string>): string | undefined {
  const rFontTag = block.match(/<w:rFonts\b[^>]*\/?>/i)?.[0];
  if (!rFontTag) return undefined;
  const ascii = getXmlAttr(rFontTag, "w:ascii");
  if (ascii && isUsableFontFamily(ascii)) return cleanFontNameToken(ascii);
  const asciiTheme = getXmlAttr(rFontTag, "w:asciiTheme");
  if (asciiTheme && themeMap[asciiTheme]) return themeMap[asciiTheme];
  const hAnsi = getXmlAttr(rFontTag, "w:hAnsi");
  if (hAnsi && isUsableFontFamily(hAnsi)) return cleanFontNameToken(hAnsi);
  const hAnsiTheme = getXmlAttr(rFontTag, "w:hAnsiTheme");
  if (hAnsiTheme && themeMap[hAnsiTheme]) return themeMap[hAnsiTheme];
  const cs = getXmlAttr(rFontTag, "w:cs");
  if (cs && isUsableFontFamily(cs)) return cleanFontNameToken(cs);
  return undefined;
}

export function extractPrimaryFontFromDocxXml(
  themeXml?: string | null,
  stylesXml?: string | null,
  documentXml?: string | null
): string | undefined {
  const themeMap = extractDocxThemeFontMap(themeXml);
  if (stylesXml) {
    const docDefaultsMatch = stylesXml.match(/<w:docDefaults[\s\S]*?<\/w:docDefaults>/i);
    if (docDefaultsMatch) {
      const f = resolveFontFromRFontsBlock(docDefaultsMatch[0], themeMap);
      if (f) return f;
    }
    const normalStyleMatch = stylesXml.match(
      /<w:style\b[^>]*w:type="paragraph"[^>]*w:default="1"[^>]*>[\s\S]*?<\/w:style>/i
    );
    if (normalStyleMatch) {
      const f = resolveFontFromRFontsBlock(normalStyleMatch[0], themeMap);
      if (f) return f;
    }
  }
  if (themeMap.minorHAnsi) return themeMap.minorHAnsi;
  const all = extractFontFamiliesFromDocxXml([documentXml || "", stylesXml || "", themeXml || ""]);
  return all[0];
}

export function extractFontFamiliesFromCss(cssText: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const regex = /font-family\s*:\s*([^;}{]+)(?:[;}{]|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cssText)) !== null) {
    const parts = m[1].split(",");
    for (const part of parts) {
      const clean = cleanFontNameToken(part.replace(/!important/gi, ""));
      if (!isUsableFontFamily(clean)) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function extractCssFontFamily(rawFontFamily: string | null | undefined): string | undefined {
  if (!rawFontFamily) return undefined;
  const parts = rawFontFamily.split(",");
  for (const part of parts) {
    const clean = cleanFontNameToken(part.replace(/!important/gi, ""));
    if (isUsableFontFamily(clean)) return clean;
  }
  return undefined;
}

export function getFontFallbackSpec(family: string): FontFallbackSpec {
  const clean = cleanFontNameToken(family);
  const key = clean.toLowerCase();
  if (!clean || GENERIC_FAMILIES.has(key)) return {};
  const mapped = OFFICE_FONT_TWINS[key];
  if (mapped) {
    return {
      googleFamily: mapped.twin,
      metricTwin: mapped.twin,
      generic: mapped.generic,
    };
  }
  return { googleFamily: clean };
}

export function detectNonLatinScripts(sampleText: string): string[] {
  if (!sampleText) return [];
  const scripts: string[] = [];
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(sampleText)) scripts.push("Noto Sans Arabic");
  if (/[\u0900-\u097F]/.test(sampleText)) scripts.push("Noto Sans Devanagari");
  if (/[\u0E00-\u0E7F]/.test(sampleText)) scripts.push("Noto Sans Thai");
  if (/[\u0590-\u05FF]/.test(sampleText)) scripts.push("Noto Sans Hebrew");
  if (/[\u0980-\u09FF]/.test(sampleText)) scripts.push("Noto Sans Bengali");
  if (/[\u0B80-\u0BFF]/.test(sampleText)) scripts.push("Noto Sans Tamil");
  if (/[\u3040-\u30FF]/.test(sampleText)) scripts.push("Noto Sans JP");
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sampleText)) scripts.push("Noto Sans KR");
  if (/[\u4E00-\u9FFF]/.test(sampleText)) scripts.push("Noto Sans SC");
  return scripts;
}

export function buildGoogleFontsCss2Url(
  family: string,
  variant: "full" | "basic" | "simple" = "full"
): string {
  const encoded = encodeURIComponent(cleanFontNameToken(family)).replace(/%20/g, "+");
  if (variant === "full") {
    return `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,700&display=swap`;
  }
  if (variant === "basic") {
    return `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${encoded}&display=swap`;
}

// ---------- Browser-side font resolution, embedding, & Google Fonts caching ----------

const googleCssCache = new Map<string, string>();
let localFontCanvasCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (localFontCanvasCtx === undefined) {
    const canvas = document.createElement("canvas");
    localFontCanvasCtx = canvas.getContext("2d");
  }
  return localFontCanvasCtx;
}

function isLocalFontAvailable(family: string, genericHint?: string): boolean {
  const ctx = getMeasureCtx();
  if (!ctx) return false;
  const sample = "mmmmmmmmmmlli1WW@#&0123456789";
  const baselines = ["monospace", "serif", "sans-serif"];
  const safeName = family.replace(/"/g, '\\"');
  let differsFromAny = false;
  let matchesOwnGeneric = false;
  for (const base of baselines) {
    ctx.font = `72px ${base}`;
    const baseWidth = ctx.measureText(sample).width;
    ctx.font = `72px "${safeName}", ${base}`;
    const testWidth = ctx.measureText(sample).width;
    const diff = Math.abs(testWidth - baseWidth);
    if (diff > 0.5) {
      differsFromAny = true;
    } else if (genericHint && base === genericHint) {
      matchesOwnGeneric = true;
    }
  }
  // If an Office font matches its generic baseline identically (e.g. Linux aliasing "Times New Roman" -> generic serif),
  // return false so we register the metric-twin @font-face with local('Original') priority first!
  if (matchesOwnGeneric) return false;
  return differsFromAny;
}

async function fetchWithTimeout(url: string, timeoutMs = 2500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGoogleFontCss(googleFamily: string): Promise<string> {
  const cacheKey = googleFamily.toLowerCase();
  if (googleCssCache.has(cacheKey)) {
    return googleCssCache.get(cacheKey) || "";
  }

  for (const variant of ["full", "basic", "simple"] as const) {
    try {
      const res = await fetchWithTimeout(buildGoogleFontsCss2Url(googleFamily, variant), 2500);
      if (res.ok) {
        const css = await res.text();
        if (css.includes("@font-face")) {
          googleCssCache.set(cacheKey, css);
          return css;
        }
      }
    } catch {
      // network error or timeout — abort retrying additional variants for speed
      break;
    }
  }

  googleCssCache.set(cacheKey, "");
  return "";
}

function buildAliasedFontFaceCss(sourceCss: string, originalFamily: string): string {
  const safeOriginal = originalFamily.replace(/'/g, "\\'");
  return sourceCss.replace(/@font-face\s*\{([^}]*)\}/gi, (_full, body: string) => {
    const isItalic = /font-style\s*:\s*italic/i.test(body);
    const weightMatch = body.match(/font-weight\s*:\s*(\d+)/i);
    const weight = weightMatch ? Number(weightMatch[1]) : 400;
    const isBold = weight >= 600;

    // Build exact local() style variants so bold/italic NEVER collapse to Regular on Windows/macOS/iOS
    const localCandidates: string[] = [];
    if (!isBold && !isItalic) {
      localCandidates.push(`local('${safeOriginal}')`);
    } else if (isBold && !isItalic) {
      localCandidates.push(`local('${safeOriginal} Bold')`, `local('${safeOriginal}-Bold')`);
    } else if (!isBold && isItalic) {
      localCandidates.push(`local('${safeOriginal} Italic')`, `local('${safeOriginal}-Italic')`);
    } else {
      localCandidates.push(`local('${safeOriginal} Bold Italic')`, `local('${safeOriginal}-BoldItalic')`);
    }

    const updatedBody = body
      .replace(/font-family\s*:\s*['"]?[^;'"]+['"]?\s*;/gi, `font-family: '${safeOriginal}';`)
      .replace(/src\s*:\s*(url\()/gi, `src: ${localCandidates.join(", ")}, $1`);
    return `@font-face {${updatedBody}}`;
  });
}

function resolveZipPath(basePath: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const folder = basePath.includes("/") ? basePath.slice(0, basePath.lastIndexOf("/") + 1) : "";
  const parts = (folder + target).split("/");
  const resolved: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") resolved.pop();
    else resolved.push(p);
  }
  return resolved.join("/");
}

async function loadEmbeddedDocxFonts(
  zip: JSZip,
  targetDoc: Document = document,
  targetWin: Window & typeof globalThis = window
): Promise<Set<string>> {
  const loadedFamilies = new Set<string>();
  const fontTableFile = zip.file("word/fontTable.xml");
  const relsFile = zip.file("word/_rels/fontTable.xml.rels");
  const FontFaceCtor = (targetWin as unknown as { FontFace?: typeof FontFace }).FontFace || globalThis.FontFace;
  if (!fontTableFile || !relsFile || typeof FontFaceCtor === "undefined") return loadedFamilies;

  try {
    const [fontTableXml, relsXml] = await Promise.all([
      fontTableFile.async("string"),
      relsFile.async("string"),
    ]);
    const parser = new DOMParser();
    const ftDoc = parser.parseFromString(fontTableXml, "application/xml");
    const relsDoc = parser.parseFromString(relsXml, "application/xml");

    const relMap = new Map<string, string>();
    const relNodes = relsDoc.getElementsByTagNameNS("*", "Relationship");
    for (let i = 0; i < relNodes.length; i++) {
      const id = relNodes[i].getAttribute("Id");
      const target = relNodes[i].getAttribute("Target");
      if (id && target) {
        relMap.set(id, resolveZipPath("word/fontTable.xml", target));
      }
    }

    const fontNodes = ftDoc.getElementsByTagNameNS("*", "font");
    const jobs: Array<Promise<void>> = [];

    for (let i = 0; i < fontNodes.length; i++) {
      const fNode = fontNodes[i];
      const familyName = fNode.getAttribute("w:name") || fNode.getAttribute("name");
      if (!familyName) continue;

      const embedSpecs: Array<{ tag: string; weight: string; style: string }> = [
        { tag: "embedRegular", weight: "400", style: "normal" },
        { tag: "embedBold", weight: "700", style: "normal" },
        { tag: "embedItalic", weight: "400", style: "italic" },
        { tag: "embedBoldItalic", weight: "700", style: "italic" },
      ];

      for (const spec of embedSpecs) {
        const el = fNode.getElementsByTagNameNS("*", spec.tag)[0];
        if (!el) continue;
        const rId =
          el.getAttribute("r:id") ||
          el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ||
          el.getAttribute("id");
        if (!rId) continue;
        const fontPath = relMap.get(rId);
        if (!fontPath) continue;
        const fontFile = zip.file(fontPath);
        if (!fontFile) continue;
        const fontKey = el.getAttribute("w:fontKey") || el.getAttribute("fontKey");

        jobs.push(
          (async () => {
            try {
              const rawBytes = await fontFile.async("uint8array");
              const cleanBytes = deobfuscateOdttf(rawBytes, fontKey);
              const ab = cleanBytes.buffer.slice(
                cleanBytes.byteOffset,
                cleanBytes.byteOffset + cleanBytes.byteLength
              ) as ArrayBuffer;
              const face = new FontFaceCtor(familyName, ab, {
                weight: spec.weight,
                style: spec.style,
              });
              await face.load();
              targetDoc.fonts.add(face);
              loadedFamilies.add(familyName.toLowerCase());
            } catch {
              // ignore corrupted or unsupported embedded font file
            }
          })()
        );
      }
    }

    await Promise.allSettled(jobs);
  } catch {
    // ignore fontTable parse errors
  }

  return loadedFamilies;
}

async function ensureFontsInDocument(
  targetDoc: Document,
  requestedFamilies: string[],
  embeddedFamilies: Set<string>,
  scriptFallbacks: string[]
): Promise<{ styleEl: HTMLStyleElement | null; fallbackFamilies: string[] }> {
  const uniqueFamilies = new Map<string, string>();
  for (const fam of requestedFamilies) {
    const clean = cleanFontNameToken(fam);
    if (!isUsableFontFamily(clean)) continue;
    const key = clean.toLowerCase();
    if (!uniqueFamilies.has(key)) uniqueFamilies.set(key, clean);
  }

  // Cap external lookups to avoid stalling on pathological documents with 100+ unused fonts in fontTable.xml
  const missingEntries: Array<{ original: string; spec: FontFallbackSpec }> = [];
  for (const [key, original] of uniqueFamilies.entries()) {
    if (embeddedFamilies.has(key)) continue;
    const spec = getFontFallbackSpec(original);
    if (isLocalFontAvailable(original, spec.generic)) continue;
    if (spec.googleFamily) {
      missingEntries.push({ original, spec });
    }
    if (missingEntries.length >= 20) break;
  }

  const scriptEntries = scriptFallbacks.filter(
    (fam) => !embeddedFamilies.has(fam.toLowerCase()) && !isLocalFontAvailable(fam)
  );

  const cssBlocks: string[] = [];
  const fontNamesToWarm: string[] = [];

  await Promise.allSettled(
    missingEntries.map(async ({ original, spec }) => {
      if (!spec.googleFamily) return;
      const css = await fetchGoogleFontCss(spec.googleFamily);
      if (!css) return;
      // Always register under the requested family name so existing DOCX / HTML CSS picks it up with zero rewriting!
      if (spec.metricTwin && spec.metricTwin.toLowerCase() !== original.toLowerCase()) {
        cssBlocks.push(buildAliasedFontFaceCss(css, original));
      } else {
        cssBlocks.push(css);
      }
      fontNamesToWarm.push(original);
    })
  );

  const loadedScriptFamilies: string[] = [];
  await Promise.allSettled(
    scriptEntries.map(async (fam) => {
      const css = await fetchGoogleFontCss(fam);
      if (!css) return;
      cssBlocks.push(css);
      fontNamesToWarm.push(fam);
      loadedScriptFamilies.push(fam);
    })
  );

  let styleEl: HTMLStyleElement | null = null;
  if (cssBlocks.length > 0) {
    styleEl = targetDoc.createElement("style");
    styleEl.setAttribute("data-vf-fonts", "1");
    styleEl.textContent = cssBlocks.join("\n");
    (targetDoc.head || targetDoc.documentElement).appendChild(styleEl);
  }

  // Explicitly trigger font binary download & decode BEFORE html2canvas captures pixels!
  if ("fonts" in targetDoc && fontNamesToWarm.length > 0) {
    const loadTasks: Array<Promise<unknown>> = [];
    for (const fam of fontNamesToWarm) {
      const safe = fam.replace(/"/g, '\\"');
      loadTasks.push(targetDoc.fonts.load(`400 16px "${safe}"`).catch(() => []));
      loadTasks.push(targetDoc.fonts.load(`700 16px "${safe}"`).catch(() => []));
      loadTasks.push(targetDoc.fonts.load(`italic 400 16px "${safe}"`).catch(() => []));
      loadTasks.push(targetDoc.fonts.load(`italic 700 16px "${safe}"`).catch(() => []));
    }
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
    await Promise.race([Promise.allSettled(loadTasks), timeout]);
  }

  if ("fonts" in targetDoc) {
    await Promise.race([
      targetDoc.fonts.ready.catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }

  return { styleEl, fallbackFamilies: loadedScriptFamilies };
}

export async function inspectAndLoadDocxFonts(
  bytes: ArrayBuffer,
  targetDoc: Document = document,
  targetWin: Window = window
): Promise<{
  preparedBytes: ArrayBuffer;
  themeMap: Record<string, string>;
  families: string[];
  primaryFont?: string;
  scriptFallbacks: string[];
  cleanup: () => void;
}> {
  let preparedBytes = bytes;
  let themeMap: Record<string, string> = {};
  let embeddedFamilies = new Set<string>();
  let primaryFont: string | undefined;
  let families: string[] = [];
  let scriptFallbacks: string[] = [];
  let styleEl: HTMLStyleElement | null = null;

  try {
    const zip = await JSZip.loadAsync(bytes.slice(0));
    embeddedFamilies = await loadEmbeddedDocxFonts(zip, targetDoc, targetWin as Window & typeof globalThis);

    const readIfExists = async (path: string) => {
      const f = zip.file(path);
      return f ? await f.async("string") : "";
    };

    const [docXml, stylesXml, themeXml, fontTableXml] = await Promise.all([
      readIfExists("word/document.xml"),
      readIfExists("word/styles.xml"),
      readIfExists("word/theme/theme1.xml"),
      readIfExists("word/fontTable.xml"),
    ]);

    themeMap = extractDocxThemeFontMap(themeXml);

    // Patch ALL Word XML parts that contain w:rFonts missing w:ascii or using w:asciiTheme / w:hAnsi / w:cs
    const xmlTargets = Object.keys(zip.files).filter(
      (name) =>
        name.startsWith("word/") &&
        name.endsWith(".xml") &&
        !zip.files[name].dir &&
        !name.includes("theme") &&
        !name.includes("fontTable")
    );
    let zipModified = false;
    for (const path of xmlTargets) {
      const f = zip.file(path);
      if (!f) continue;
      const raw = path === "word/document.xml" ? docXml : path === "word/styles.xml" ? stylesXml : await f.async("string");
      if (!raw.includes("rFonts")) continue;
      const patched = patchDocxRFontsXml(raw, themeMap);
      if (patched.changed) {
        zip.file(path, patched.xml);
        zipModified = true;
      }
    }
    if (zipModified) {
      preparedBytes = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    }

    // Prioritize fonts actually referenced in document.xml, styles.xml, and theme1.xml BEFORE unused entries in fontTable.xml
    families = extractFontFamiliesFromDocxXml([docXml, stylesXml, themeXml, fontTableXml]);
    primaryFont = extractPrimaryFontFromDocxXml(themeXml, stylesXml, docXml);

    // Strip XML tags briefly to detect non-Latin scripts accurately
    const plainSample = docXml.replace(/<[^>]+>/g, " ").slice(0, 60000);
    scriptFallbacks = detectNonLatinScripts(plainSample);

    const res = await ensureFontsInDocument(targetDoc, families, embeddedFamilies, scriptFallbacks);
    styleEl = res.styleEl;
    scriptFallbacks = res.fallbackFamilies;
  } catch {
    // Non-fatal: conversion continues cleanly with available fonts
  }

  return {
    preparedBytes,
    themeMap,
    families,
    primaryFont,
    scriptFallbacks,
    cleanup: () => {
      styleEl?.remove();
    },
  };
}

export async function ensureHtmlFontsLoaded(
  targetDoc: Document
): Promise<{ fallbackFamilies: string[]; cleanup: () => void }> {
  let styleEl: HTMLStyleElement | null = null;
  let fallbackFamilies: string[] = [];
  try {
    const cssChunks: string[] = [];
    targetDoc.querySelectorAll("style").forEach((s) => {
      if (s.textContent) cssChunks.push(s.textContent);
    });
    targetDoc.querySelectorAll("[style]").forEach((el) => {
      const st = el.getAttribute("style");
      if (st && st.toLowerCase().includes("font-family")) cssChunks.push(st);
    });
    targetDoc.querySelectorAll("font[face]").forEach((el) => {
      const face = el.getAttribute("face");
      if (face) cssChunks.push(`font-family: ${face};`);
    });

    const families = extractFontFamiliesFromCss(cssChunks.join("\n"));
    const sampleText = (targetDoc.body?.textContent || "").slice(0, 60000);
    const scripts = detectNonLatinScripts(sampleText);

    const res = await ensureFontsInDocument(targetDoc, families, new Set(), scripts);
    styleEl = res.styleEl;
    fallbackFamilies = res.fallbackFamilies;
  } catch {
    // non-fatal
  }

  return {
    fallbackFamilies,
    cleanup: () => {
      styleEl?.remove();
    },
  };
}

export async function getPrimaryFontFromDocxBytes(bytes: ArrayBuffer): Promise<string | undefined> {
  try {
    const zip = await JSZip.loadAsync(bytes.slice(0));
    const readIfExists = async (path: string) => {
      const f = zip.file(path);
      return f ? await f.async("string") : "";
    };
    const [stylesXml, themeXml, docXml] = await Promise.all([
      readIfExists("word/styles.xml"),
      readIfExists("word/theme/theme1.xml"),
      readIfExists("word/document.xml"),
    ]);
    return extractPrimaryFontFromDocxXml(themeXml, stylesXml, docXml);
  } catch {
    return undefined;
  }
}
