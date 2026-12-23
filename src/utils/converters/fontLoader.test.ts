import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleFontsCss2Url,
  cleanPdfFontName,
  deobfuscateOdttf,
  detectNonLatinScripts,
  extractCssFontFamily,
  extractFontFamiliesFromCss,
  extractFontFamiliesFromDocxXml,
  extractPrimaryFontFromDocxXml,
  getFontFallbackSpec,
} from "./fontLoader";

test("cleanPdfFontName strips subset prefixes and style suffixes", () => {
  assert.equal(cleanPdfFontName("ABCDEF+TimesNewRomanPSMT"), "Times New Roman");
  assert.equal(cleanPdfFontName("BCDEEE+Calibri-Bold"), "Calibri");
  assert.equal(cleanPdfFontName("XYZWVQ+Arial-BoldItalicMT"), "Arial");
  assert.equal(cleanPdfFontName("CourierNewPS-BoldMT"), "Courier New");
  assert.equal(cleanPdfFontName("QWERAS+Poppins-SemiBold"), "Poppins");
  assert.equal(cleanPdfFontName("ABCDEF+PlayfairDisplay-Italic"), "Playfair Display");
  assert.equal(cleanPdfFontName("PlusJakartaSans-Bold"), "Plus Jakarta Sans");
  assert.equal(cleanPdfFontName("Helvetica,Bold"), "Helvetica");
  assert.equal(cleanPdfFontName("g_d0_f1"), "");
  assert.equal(cleanPdfFontName("F1"), "");
  assert.equal(cleanPdfFontName("sans-serif"), "");
});

test("deobfuscateOdttf XORs first 32 bytes using reversed GUID and leaves unobfuscated intact", () => {
  const original = new Uint8Array(40);
  for (let i = 0; i < 40; i++) original[i] = i + 1;

  // Unobfuscated when no GUID is provided
  const untouched = deobfuscateOdttf(original, null);
  assert.deepEqual(untouched, original);

  // Double-XORing with a valid GUID restores exact original bytes
  const guid = "{11223344-5566-7788-99AA-BBCCDDEEFF00}";
  const obfuscated = deobfuscateOdttf(original, guid);
  assert.notDeepEqual(obfuscated.slice(0, 32), original.slice(0, 32));
  assert.deepEqual(obfuscated.slice(32), original.slice(32));
  const restored = deobfuscateOdttf(obfuscated, guid);
  assert.deepEqual(restored, original);
});

test("extractFontFamiliesFromDocxXml collects unique real font names and ignores theme tokens", () => {
  const docXml = `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Traditional Arabic"/><w:rFonts w:ascii="+mj-lt"/></w:rPr>`;
  const stylesXml = `<w:rFonts w:ascii="Times New Roman" w:eastAsia="Yu Gothic"/>`;
  const themeXml = `<a:latin typeface="Georgia"/>`;
  const fontTableXml = `<w:font w:name="Poppins"/><w:font w:name="Calibri"/>`;

  const fonts = extractFontFamiliesFromDocxXml([docXml, stylesXml, themeXml, fontTableXml]);
  assert.deepEqual(fonts, ["Calibri", "Traditional Arabic", "Times New Roman", "Yu Gothic", "Georgia", "Poppins"]);
});

test("extractPrimaryFontFromDocxXml favors docDefaults then minorFont", () => {
  const stylesXml = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia"/></w:rPr></w:rPrDefault></w:docDefaults>`;
  const themeXml = `<a:minorFont><a:latin typeface="Calibri"/></a:minorFont>`;
  assert.equal(extractPrimaryFontFromDocxXml(themeXml, stylesXml, ""), "Georgia");
  assert.equal(extractPrimaryFontFromDocxXml(themeXml, "", ""), "Calibri");
});

test("getFontFallbackSpec returns exact metric twins for Office fonts and direct names for Google Fonts", () => {
  assert.equal(getFontFallbackSpec("Calibri").metricTwin, "Carlito");
  assert.equal(getFontFallbackSpec("Cambria").metricTwin, "Caladea");
  assert.equal(getFontFallbackSpec("Times New Roman").metricTwin, "Tinos");
  assert.equal(getFontFallbackSpec("Arial").metricTwin, "Arimo");
  assert.equal(getFontFallbackSpec("Courier New").metricTwin, "Cousine");
  assert.equal(getFontFallbackSpec("Georgia").metricTwin, "Gelasio");
  assert.equal(getFontFallbackSpec("Poppins").googleFamily, "Poppins");
  assert.equal(getFontFallbackSpec("Playfair Display").metricTwin, undefined);
  assert.equal(getFontFallbackSpec("Playfair Display").googleFamily, "Playfair Display");
});

test("extractFontFamiliesFromCss and extractCssFontFamily parse CSS stacks cleanly", () => {
  const css = `
    body { font-family: "Playfair Display", Georgia, serif; }
    code { font-family: var(--mono), 'Fira Code', monospace; }
  `;
  assert.deepEqual(extractFontFamiliesFromCss(css), ["Playfair Display", "Georgia", "Fira Code"]);
  assert.equal(extractCssFontFamily('"Montserrat", sans-serif'), "Montserrat");
  assert.equal(extractCssFontFamily("system-ui, sans-serif"), undefined);
});

test("detectNonLatinScripts detects scripts accurately", () => {
  assert.deepEqual(detectNonLatinScripts("Halo dunia, selamat pagi!"), []);
  assert.ok(detectNonLatinScripts("مرحبا بالعالم").includes("Noto Sans Arabic"));
  assert.ok(detectNonLatinScripts("こんにちは世界").includes("Noto Sans JP"));
  assert.ok(detectNonLatinScripts("สวัสดี").includes("Noto Sans Thai"));
  assert.ok(detectNonLatinScripts("안녕하세요").includes("Noto Sans KR"));
});

test("buildGoogleFontsCss2Url encodes spaces and variants", () => {
  assert.equal(
    buildGoogleFontsCss2Url("Times New Roman", "basic"),
    "https://fonts.googleapis.com/css2?family=Times+New+Roman:ital,wght@0,400;0,700;1,400;1,700&display=swap"
  );
  assert.equal(
    buildGoogleFontsCss2Url("Anton", "simple"),
    "https://fonts.googleapis.com/css2?family=Anton&display=swap"
  );
});
