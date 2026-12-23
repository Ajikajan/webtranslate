import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MODEL,
  MAX_OCR_BASE64_BYTES,
  buildOcrPrompt,
  buildTranslateImagePrompt,
  buildTranslateInput,
  buildTranslateInstruction,
  getApiErrorInfo,
  isValidBase64,
  normalizeImageTranslationResult,
  streamWithFirstTokenHedge,
  stripWrappingTextTags,
  validateOcrPayload,
  validateTranslateImagePayload,
  validateTranslatePayload,
} from "./shared/ai.ts";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const MISSING_KEY_MSG =
  "Kunci API Gemini belum tersedia di environment server (Settings > Secrets).";

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "25mb" }));

  app.use("/api", (_req: Request, res: Response, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  app.get("/api/health", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, service: "verbafile" });
  });

  // Zero-token warm-up ping so connection is ready before typing finishes
  app.head("/api/translate", (_req: Request, res: Response) => {
    res.status(204).end();
  });
  app.get("/api/translate", (_req: Request, res: Response) => {
    res.status(204).end();
  });

  // Real-time streaming translation (SSE)
  app.post("/api/translate", async (req: Request, res: Response) => {
    const parsed = validateTranslatePayload(req.body);
    if (!parsed.ok) {
      res.status(parsed.status).json({ error: parsed.error });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: MISSING_KEY_MSG });
      return;
    }

    const systemInstruction = buildTranslateInstruction(
      parsed.sourceLang,
      parsed.targetLang,
      parsed.tone,
      false
    );

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    res.write(": ok\n\n");

    const wrappedInput = buildTranslateInput(parsed.text, parsed.sourceLang, parsed.targetLang);

    const outerAbort = new AbortController();
    let closed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        closed = true;
        outerAbort.abort();
      }
    });

    try {
      const sentAnyText = await streamWithFirstTokenHedge(
        async (signal) => {
          const stream = await ai.interactions.create({
            model: GEMINI_MODEL,
            input: wrappedInput,
            system_instruction: systemInstruction,
            stream: true,
            store: false,
          });
          return (async function* () {
            for await (const event of stream) {
              if (signal.aborted || closed) break;
              if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
                yield event.delta.text;
              }
            }
          })();
        },
        (delta) => {
          if (!closed) {
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        },
        {
          hedgeAfterMs: 1800,
          enableHedge: parsed.text.length <= 4000,
          outerSignal: outerAbort.signal,
        }
      );

      if (!closed) {
        if (!sentAnyText) {
          res.write(
            `data: ${JSON.stringify({ error: "Model tidak mengembalikan teks terjemahan. Silakan coba lagi." })}\n\n`
          );
        } else {
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        }
        res.end();
      }
    } catch (err) {
      const info = getApiErrorInfo(err, Boolean(process.env.GEMINI_API_KEY), MISSING_KEY_MSG);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: info.message })}\n\n`);
        res.end();
      }
    }
  });

  // Non-streaming JSON translation with detected source language + optional alternatives
  app.post("/api/translate-meta", async (req: Request, res: Response) => {
    const parsed = validateTranslatePayload(req.body);
    if (!parsed.ok) {
      res.status(parsed.status).json({ error: parsed.error });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: MISSING_KEY_MSG });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: buildTranslateInput(parsed.text, parsed.sourceLang, parsed.targetLang),
        system_instruction: buildTranslateInstruction(
          parsed.sourceLang,
          parsed.targetLang,
          parsed.tone,
          true
        ),
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              detectedLanguage: {
                type: "string",
                description:
                  "Detected source language name in Indonesian (e.g., Inggris, Indonesia, Jepang, Arab).",
              },
              translation: {
                type: "string",
                description: "The translated text.",
              },
              romanization: {
                type: "string",
                description:
                  "Transliteration/romanization if the target script is non-Latin (empty string otherwise).",
              },
            },
            required: ["detectedLanguage", "translation", "romanization"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const result = JSON.parse(raw) as Record<string, unknown>;
      res.setHeader("Cache-Control", "no-store");
      res.json({
        detectedLanguage: typeof result.detectedLanguage === "string" ? result.detectedLanguage : "",
        translation:
          typeof result.translation === "string" ? stripWrappingTextTags(result.translation) : "",
        romanization: typeof result.romanization === "string" ? result.romanization : "",
      });
    } catch (err) {
      const info = getApiErrorInfo(err, Boolean(process.env.GEMINI_API_KEY), MISSING_KEY_MSG);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Multimodal OCR for scanned PDFs and images -> clean editable text / markdown
  app.post("/api/ocr", async (req: Request, res: Response) => {
    const parsed = validateOcrPayload(req.body, MAX_OCR_BASE64_BYTES, "12 MB");
    if (!parsed.ok) {
      res.status(parsed.status).json({ error: parsed.error });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: MISSING_KEY_MSG });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          {
            type: parsed.blockType,
            mime_type: parsed.normalizedMime,
            data: parsed.base64Data,
          },
          {
            type: "text",
            text: buildOcrPrompt(parsed.outputFormat, parsed.languageHint),
          },
        ],
        generation_config: { thinking_level: "low" },
        store: false,
      });

      res.setHeader("Cache-Control", "no-store");
      res.json({ text: interaction.output_text || "" });
    } catch (err) {
      const info = getApiErrorInfo(err, Boolean(process.env.GEMINI_API_KEY), MISSING_KEY_MSG);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Google Scan / Lens style visual image translation with bounding boxes
  app.post("/api/translate-image", async (req: Request, res: Response) => {
    const parsed = validateTranslateImagePayload(req.body, MAX_OCR_BASE64_BYTES, "12 MB");
    if (!parsed.ok) {
      res.status(parsed.status).json({ error: parsed.error });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: MISSING_KEY_MSG });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          {
            type: "image",
            mime_type: parsed.normalizedMime,
            data: parsed.base64Data,
          },
          {
            type: "text",
            text: buildTranslateImagePrompt(parsed.sourceLang, parsed.targetLang, parsed.tone),
          },
        ],
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              detectedLanguage: {
                type: "string",
                description:
                  "Detected primary source language name in Indonesian (e.g., Jepang, Inggris, Korea, Arab, Mandarin).",
              },
              originalText: {
                type: "string",
                description: "All extracted visible text from the image in reading order.",
              },
              translatedText: {
                type: "string",
                description: "Full translation of the extracted text in reading order.",
              },
              blocks: {
                type: "array",
                description: "Detected visual text regions with bounding boxes normalized 0..1000.",
                items: {
                  type: "object",
                  properties: {
                    original: { type: "string", description: "Original text inside this visual block." },
                    translated: { type: "string", description: "Translated text for this visual block." },
                    box_2d: {
                      type: "array",
                      description: "Bounding box as [ymin, xmin, ymax, xmax] normalized from 0 to 1000.",
                      items: { type: "number" },
                    },
                  },
                  required: ["original", "translated", "box_2d"],
                },
              },
            },
            required: ["detectedLanguage", "originalText", "translatedText", "blocks"],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || "{}";
      let rawJson: unknown = {};
      try {
        rawJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: "Hasil scan gambar tidak dapat dibaca. Coba foto ulang lebih jelas.",
        });
        return;
      }

      res.setHeader("Cache-Control", "no-store");
      res.json(normalizeImageTranslationResult(rawJson));
    } catch (err) {
      const info = getApiErrorInfo(err, Boolean(process.env.GEMINI_API_KEY), MISSING_KEY_MSG);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Vector PDF compression via Ghostscript (preserves 100% selectable text, vectors, fonts, links)
  app.post("/api/compress-pdf", async (req: Request, res: Response) => {
    const base64Data = typeof req.body?.base64Data === "string" ? req.body.base64Data.trim() : "";
    const level = typeof req.body?.level === "string" ? req.body.level : "ebook";
    if (!base64Data) {
      res.status(400).json({ error: "Data PDF kosong." });
      return;
    }
    if (!isValidBase64(base64Data)) {
      res.status(400).json({ error: "Data PDF base64 tidak valid." });
      return;
    }

    const preset =
      level === "screen"
        ? "/screen"
        : level === "printer"
        ? "/printer"
        : level === "prepress"
        ? "/prepress"
        : "/ebook";

    const id = crypto.randomUUID();
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `vf-in-${id}.pdf`);
    const outputPath = path.join(tmpDir, `vf-out-${id}.pdf`);

    try {
      const inputBuf = Buffer.from(base64Data, "base64");
      if (inputBuf.length > 35 * 1024 * 1024) {
        res.status(400).json({ error: "Ukuran PDF melebihi batas kompresi server (35 MB)." });
        return;
      }
      await fs.promises.writeFile(inputPath, inputBuf);
      await execFileAsync(
        "gs",
        [
          "-sDEVICE=pdfwrite",
          "-dCompatibilityLevel=1.5",
          `-dPDFSETTINGS=${preset}`,
          "-dNOPAUSE",
          "-dQUIET",
          "-dBATCH",
          "-dDetectDuplicateImages=true",
          "-dCompressFonts=true",
          "-dSubsetFonts=true",
          `-sOutputFile=${outputPath}`,
          inputPath,
        ],
        { timeout: 30000 }
      );
      const outputBuf = await fs.promises.readFile(outputPath);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Cache-Control", "no-store");
      res.send(outputBuf);
    } catch (err) {
      const anyErr = err as { code?: string };
      if (anyErr?.code === "ENOENT") {
        res.status(501).json({ unavailable: true, error: "Ghostscript tidak tersedia di host ini." });
      } else {
        res.status(500).json({ error: "Kompresi vektor PDF gagal dijalankan." });
      }
    } finally {
      await Promise.allSettled([
        fs.promises.unlink(inputPath).catch(() => undefined),
        fs.promises.unlink(outputPath).catch(() => undefined),
      ]);
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VerbaFile server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
