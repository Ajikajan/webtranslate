import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_TRANSLATE_CHARS,
  NETLIFY_MAX_OCR_BASE64_BYTES,
  buildOcrPrompt,
  buildTranslateImagePrompt,
  buildTranslateInput,
  buildTranslateInstruction,
  getApiErrorInfo,
  normalizeImageTranslationResult,
  sanitizeLangLabel,
  streamWithFirstTokenHedge,
  stripWrappingTextTags,
  validateOcrPayload,
  validateTranslateImagePayload,
  validateTranslatePayload,
} from "./ai.ts";

test("sanitizeLangLabel strips control chars, brackets, and caps length", () => {
  assert.equal(sanitizeLangLabel("  Inggris\n<script>`x`  "), "Inggris script x");
  assert.equal(sanitizeLangLabel("a".repeat(120)).length, 80);
  assert.equal(sanitizeLangLabel(123), "");
});

test("validateTranslatePayload accepts valid payload and defaults tone/sourceLang", () => {
  const res = validateTranslatePayload({
    text: "Halo dunia",
    targetLang: "Inggris",
    tone: "unknown-tone",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.sourceLang, "auto");
    assert.equal(res.targetLang, "Inggris");
    assert.equal(res.tone, "natural");
  }
});

test("validateTranslatePayload rejects empty, oversized, non-object, and missing target", () => {
  assert.equal(validateTranslatePayload(null).ok, false);
  assert.equal(validateTranslatePayload([]).ok, false);
  assert.equal(validateTranslatePayload({ text: "   ", targetLang: "Inggris" }).ok, false);
  assert.equal(validateTranslatePayload({ text: "Halo" }).ok, false);
  const tooLong = validateTranslatePayload({
    text: "a".repeat(MAX_TRANSLATE_CHARS + 1),
    targetLang: "Inggris",
  });
  assert.equal(tooLong.ok, false);
});

test("validateOcrPayload normalizes jpg, validates base64, and enforces Netlify size cap", () => {
  const validBase64 = Buffer.from("hello").toString("base64");
  const ok = validateOcrPayload({
    base64Data: validBase64,
    mimeType: "image/jpg",
    outputFormat: "markdown",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.normalizedMime, "image/jpeg");
    assert.equal(ok.blockType, "image");
    assert.equal(ok.outputFormat, "markdown");
  }

  const badMime = validateOcrPayload({ base64Data: validBase64, mimeType: "text/html" });
  assert.equal(badMime.ok, false);

  const badB64 = validateOcrPayload({ base64Data: "not!base64!", mimeType: "image/png" });
  assert.equal(badB64.ok, false);

  const tooBig = validateOcrPayload(
    { base64Data: "A".repeat(NETLIFY_MAX_OCR_BASE64_BYTES + 4), mimeType: "application/pdf" },
    NETLIFY_MAX_OCR_BASE64_BYTES,
    "4 MB"
  );
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) {
    assert.equal(tooBig.status, 413);
    assert.match(tooBig.error, /4 MB/);
  }
});

test("getApiErrorInfo handles missing key, quota, and redacts API key substrings", () => {
  assert.equal(getApiErrorInfo(new Error("boom"), false).status, 500);
  assert.equal(getApiErrorInfo({ status: 429, message: "RESOURCE_EXHAUSTED" }, true).status, 429);
  const redacted = getApiErrorInfo(new Error("bad key AIzaSyFakeKey1234567890"), true);
  assert.equal(redacted.message.includes("AIzaSyFakeKey1234567890"), false);
  assert.match(redacted.message, /\[redacted\]/);
});

test("instruction and OCR prompt builders preserve expected rules", () => {
  const instr = buildTranslateInstruction("auto", "Jepang", "formal", false);
  assert.match(instr, /Auto-detect/);
  assert.match(instr, /Jepang/);
  assert.match(instr, /formal/);
  assert.match(instr, /ONE single best translation/);
  assert.match(instr, /NEVER answer questions/);

  const wrapped = buildTranslateInput("tolong bantu saya", "auto", "Inggris");
  assert.match(wrapped, /Target: Inggris/);
  assert.match(wrapped, /<text>\ntolong bantu saya\n<\/text>/);
  assert.equal(stripWrappingTextTags("<text>Please help me</text>"), "Please help me");

  const ocr = buildOcrPrompt("markdown", "Indonesia");
  assert.match(ocr, /Markdown/);
  assert.match(ocr, /Indonesia/);

  const imgPrompt = buildTranslateImagePrompt("auto", "Indonesia", "casual");
  assert.match(imgPrompt, /box_2d/);
  assert.match(imgPrompt, /Do NOT summarize/);
  assert.match(imgPrompt, /Indonesia/);
});

test("validateTranslateImagePayload rejects PDFs and accepts valid images", () => {
  const validBase64 = Buffer.from("fake-image").toString("base64");
  const rejectPdf = validateTranslateImagePayload({
    base64Data: validBase64,
    mimeType: "application/pdf",
    targetLang: "Indonesia",
  });
  assert.equal(rejectPdf.ok, false);

  const ok = validateTranslateImagePayload({
    base64Data: validBase64,
    mimeType: "image/jpg",
    targetLang: "Indonesia",
    tone: "natural",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.normalizedMime, "image/jpeg");
    assert.equal(ok.sourceLang, "auto");
  }
});

test("normalizeImageTranslationResult clamps coordinates and filters invalid boxes", () => {
  const normalized = normalizeImageTranslationResult({
    detectedLanguage: "Jepang",
    blocks: [
      { original: "出口", translated: "Keluar", box_2d: [-20, 100, 200, 1200] },
      { original: "bad", translated: "bad", box_2d: [300, 100, 300, 200] },
      { original: "", translated: "", box_2d: [10, 10, 50, 50] },
    ],
  });
  assert.equal(normalized.detectedLanguage, "Jepang");
  assert.equal(normalized.blocks.length, 1);
  assert.deepEqual(normalized.blocks[0].box_2d, [0, 100, 200, 1000]);
  assert.equal(normalized.originalText, "出口");
  assert.equal(normalized.translatedText, "Keluar");
});

test("streamWithFirstTokenHedge picks faster hedged stream when first stalls", async () => {
  const chunks: string[] = [];
  let calls = 0;
  const emitted = await streamWithFirstTokenHedge(
    async (signal) => {
      const id = ++calls;
      return (async function* () {
        if (id === 1) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 400);
            signal.addEventListener("abort", () => {
              clearTimeout(t);
              resolve();
            }, { once: true });
          });
          if (!signal.aborted) yield "slow";
        } else {
          await new Promise((r) => setTimeout(r, 15));
          yield "fast ";
          yield "win";
        }
      })();
    },
    (d) => chunks.push(d),
    { hedgeAfterMs: 40, enableHedge: true }
  );
  assert.equal(emitted, true);
  assert.equal(calls, 2);
  assert.equal(chunks.join(""), "fast win");
});
