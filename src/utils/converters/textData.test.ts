import test from "node:test";
import assert from "node:assert/strict";
import {
  formatBytes,
  stripExtension,
  parsePageRanges,
  detectCsvDelimiter,
  parseCsvRows,
  rowsToCsv,
  rowsToJsonObjects,
  jsonToRows,
  rowsToMarkdownTable,
  jsonToYaml,
  yamlToJson,
  jsonToXml,
  xmlToJsonSimple,
  htmlToMarkdown,
  markdownToPlainText,
  splitContentIntoSlides,
} from "./textData";

test("formatBytes formats zero, bytes, KB, and MB cleanly", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1024 * 1024 * 2.5), "2.5 MB");
});

test("stripExtension removes only the final extension", () => {
  assert.equal(stripExtension("laporan.final.pdf"), "laporan.final");
  assert.equal(stripExtension("README"), "README");
  assert.equal(stripExtension(".env"), ".env");
});

test("parsePageRanges handles single pages, ranges, reverse ranges, duplicates, and bounds", () => {
  assert.deepEqual(parsePageRanges("1-3, 5, 2, 99", 6), [1, 2, 3, 5]);
  assert.deepEqual(parsePageRanges("all", 3), [1, 2, 3]);
  assert.deepEqual(parsePageRanges("", 4), [1, 2, 3, 4]);
  assert.deepEqual(parsePageRanges("4-2", 5), [4, 3, 2]);
});

test("CSV detection, parsing with quotes, and round-trip escaping", () => {
  const sample = 'nama;kota;catatan\n"Budi, S.";Jakarta;"Suka ""kopi"""\nSiti;Bandung;Halo';
  assert.equal(detectCsvDelimiter(sample), ";");
  const rows = parseCsvRows(sample);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], "Budi, S.");
  assert.equal(rows[1][2], 'Suka "kopi"');

  const objects = rowsToJsonObjects(rows);
  assert.equal(objects[0].kota, "Jakarta");

  const csvOut = rowsToCsv(rows, ",");
  assert.ok(csvOut.includes('"Budi, S."'));
  assert.ok(csvOut.includes('"Suka ""kopi"""'));
});

test("jsonToRows flattens nested objects into tabular rows", () => {
  const data = [
    { id: 1, user: { name: "Rani", city: "Surabaya" }, tags: ["a", "b"] },
    { id: 2, user: { name: "Adi", city: "Medan" }, tags: ["c"] },
  ];
  const rows = jsonToRows(data);
  assert.deepEqual(rows[0], ["id", "user.name", "user.city", "tags"]);
  assert.deepEqual(rows[1], ["1", "Rani", "Surabaya", "a; b"]);
});

test("rowsToMarkdownTable generates valid GFM table", () => {
  const md = rowsToMarkdownTable([
    ["Produk", "Harga"],
    ["Buku", "50000"],
  ]);
  assert.equal(md, "| Produk | Harga |\n| --- | --- |\n| Buku | 50000 |");
});

test("YAML and XML round-trips preserve structured data", () => {
  const obj = { app: "VerbaFile", active: true, count: 3, meta: { env: "prod" } };
  const yaml = jsonToYaml(obj);
  assert.deepEqual(yamlToJson(yaml), obj);

  const xml = jsonToXml({ nama: "Andi", nilai: "95" }, "siswa");
  assert.deepEqual(xmlToJsonSimple(xml), { siswa: { nama: "Andi", nilai: "95" } });
});

test("htmlToMarkdown and markdownToPlainText produce readable output", () => {
  const md = htmlToMarkdown("<h1>Judul</h1><p>Halo <strong>dunia</strong></p><ul><li>Satu</li></ul>");
  assert.ok(md.includes("# Judul"));
  assert.ok(md.includes("**dunia**"));
  assert.ok(md.includes("- Satu"));

  const plain = markdownToPlainText("# Judul\n\nHalo **dunia** — [tautan](https://contoh.id)");
  assert.ok(plain.includes("Judul"));
  assert.ok(plain.includes("dunia"));
  assert.ok(plain.includes("tautan (https://contoh.id)"));
});

test("splitContentIntoSlides splits by separator and headings", () => {
  const byRule = splitContentIntoSlides("# Pembuka\nPoin A\n---\n# Isi\nPoin B");
  assert.equal(byRule.length, 2);
  assert.equal(byRule[0].title, "Pembuka");
  assert.deepEqual(byRule[1].bullets, ["Poin B"]);

  const byHeading = splitContentIntoSlides("# Satu\nIsi 1\n## Dua\nIsi 2");
  assert.equal(byHeading.length, 2);
  assert.equal(byHeading[1].title, "Dua");
});
