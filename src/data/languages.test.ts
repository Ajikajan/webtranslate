import test from "node:test";
import assert from "node:assert/strict";
import {
  WORLD_LANGUAGES,
  filterLanguages,
  findLanguageByCode,
  resolveLanguageLabel,
  resolveLanguageDisplay,
} from "./languages";

test("world language catalog has unique codes and broad global coverage", () => {
  assert.ok(WORLD_LANGUAGES.length >= 100);
  const codes = new Set(WORLD_LANGUAGES.map((l) => l.code));
  assert.equal(codes.size, WORLD_LANGUAGES.length);
});

test("filterLanguages matches Indonesian, English, native script, and code", () => {
  const jp = filterLanguages("jepang");
  assert.ok(jp.some((l) => l.code === "ja"));

  const arNative = filterLanguages("العربية");
  assert.ok(arNative.some((l) => l.code === "ar"));

  const autoRes = filterLanguages("otomatis", true);
  assert.equal(autoRes[0]?.code, "auto");

  const sw = filterLanguages("swahili");
  assert.ok(sw.some((l) => l.code === "sw"));
});

test("findLanguageByCode and resolve helpers handle standard and custom languages", () => {
  assert.equal(findLanguageByCode("id")?.nameId, "Indonesia");
  assert.equal(resolveLanguageDisplay("jv"), "Jawa");
  assert.equal(resolveLanguageLabel("auto"), "auto");
  assert.equal(resolveLanguageLabel("Bahasa Banjar Hulu"), "Bahasa Banjar Hulu");
  assert.equal(resolveLanguageDisplay("Bahasa Banjar Hulu"), "Bahasa Banjar Hulu");
});
