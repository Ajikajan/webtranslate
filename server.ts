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

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const MAX_TRANSLATE_CHARS = 25000;
const MAX_OCR_BASE64_BYTES = 18 * 1024 * 1024; // ~13MB binary image/pdf

const TONE_GUIDES: Record<string, string> = {
  natural:
    "Translate naturally and idiomatically, preserving original meaning, nuance, paragraph breaks, and formatting.",
  formal:
    "Translate using polished, respectful, formal register appropriate for official documents and polite correspondence.",
  casual:
    "Translate using relaxed, everyday conversational language suitable for friendly chats and social media.",
  academic:
    "Translate with precise, objective academic terminology suitable for papers, journals, and technical writing.",
  business:
    "Translate with crisp, professional business tone suitable for emails, proposals, and executive presentations.",
};

const ALLOWED_OCR_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

function sanitizeLangLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n\t<>`]/g, " ").trim().slice(0, 80);
}

function getApiErrorInfo(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const status = Number(anyErr?.status || anyErr?.statusCode || 500);
  const rawMessage = typeof anyErr?.message === "string" ? anyErr.message : "Terjadi kesalahan pada server AI.";

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: "Kunci API Gemini belum tersedia di environment server (Settings > Secrets).",
    };
  }
  if (status === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: status === 403 ? 403 : 400,
      message: "API key tidak valid atau ditolak. Silakan periksa API key di panel Settings > Secrets.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Kuota API sementara tercapai. Tunggu sebentar lalu coba lagi.",
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage.slice(0, 300),
  };
}

function buildTranslateInstruction(sourceLang: string, targetLang: string, tone: string, detectMode: boolean): string {
  const toneGuide = TONE_GUIDES[tone] || TONE_GUIDES.natural;
  const srcPart =
    !sourceLang || sourceLang === "auto"
      ? "Automatically detect the source language of the input text."
      : `The source language is ${sourceLang}.`;

  if (detectMode) {
    return [
      "You are an expert professional translator covering every language and dialect in the world.",
      srcPart,
      `Target language: ${targetLang}.`,
      toneGuide,
      "Preserve line breaks, markdown structure, numbers, URLs, and code blocks faithfully.",
      "Do not add explanations, notes, quotes, or commentary outside the translation.",
    ].join(" ");
  }

  return [
    "You are an expert professional translator covering every language and dialect in the world.",
    srcPart,
    `Translate the user's text directly into ${targetLang}.`,
    toneGuide,
    "Preserve line breaks, markdown structure, bullet lists, numbers, URLs, and placeholders faithfully.",
    "Output ONLY the translated text with no preamble, no quotes around the whole answer, and no extra commentary.",
  ].join(" ");
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "verbafile" });
  });

  // Real-time streaming translation (SSE)
  app.post("/api/translate", async (req: Request, res: Response) => {
    const text = typeof req.body?.text === "string" ? req.body.text : "";
    const sourceLang = sanitizeLangLabel(req.body?.sourceLang) || "auto";
    const targetLang = sanitizeLangLabel(req.body?.targetLang);
    const tone = typeof req.body?.tone === "string" ? req.body.tone : "natural";

    if (!text.trim()) {
      res.status(400).json({ error: "Teks yang akan diterjemahkan tidak boleh kosong." });
      return;
    }
    if (text.length > MAX_TRANSLATE_CHARS) {
      res.status(400).json({
        error: `Teks terlalu panjang (maksimal ${MAX_TRANSLATE_CHARS.toLocaleString("id-ID")} karakter per permintaan).`,
      });
      return;
    }
    if (!targetLang) {
      res.status(400).json({ error: "Bahasa tujuan wajib dipilih." });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "Kunci API Gemini belum tersedia di panel Settings > Secrets." });
      return;
    }

    const systemInstruction = buildTranslateInstruction(sourceLang, targetLang, tone, false);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    res.write(": ok\n\n");

    let closed = false;
    res.on("close", () => {
      if (!res.writableEnded) closed = true;
    });

    try {
      const stream = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: text,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: "minimal" },
        stream: true,
        store: false,
      });

      let sentAnyText = false;
      for await (const event of stream) {
        if (closed) break;
        if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
          sentAnyText = true;
          res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
        }
      }

      if (!closed) {
        if (!sentAnyText) {
          res.write(`data: ${JSON.stringify({ error: "Model tidak mengembalikan teks terjemahan. Silakan coba lagi." })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        }
        res.end();
      }
    } catch (err) {
      const info = getApiErrorInfo(err);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: info.message })}\n\n`);
        res.end();
      }
    }
  });

  // Non-streaming JSON translation with detected source language + optional alternatives
  app.post("/api/translate-meta", async (req: Request, res: Response) => {
    const text = typeof req.body?.text === "string" ? req.body.text : "";
    const sourceLang = sanitizeLangLabel(req.body?.sourceLang) || "auto";
    const targetLang = sanitizeLangLabel(req.body?.targetLang);
    const tone = typeof req.body?.tone === "string" ? req.body.tone : "natural";

    if (!text.trim()) {
      res.status(400).json({ error: "Teks tidak boleh kosong." });
      return;
    }
    if (text.length > MAX_TRANSLATE_CHARS) {
      res.status(400).json({
        error: `Teks terlalu panjang (maksimal ${MAX_TRANSLATE_CHARS.toLocaleString("id-ID")} karakter).`,
      });
      return;
    }
    if (!targetLang) {
      res.status(400).json({ error: "Bahasa tujuan wajib dipilih." });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "Kunci API Gemini belum tersedia di panel Settings > Secrets." });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: text,
        system_instruction: buildTranslateInstruction(sourceLang, targetLang, tone, true),
        generation_config: { thinking_level: "minimal" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              detectedLanguage: {
                type: "string",
                description: "Detected source language name in Indonesian (e.g., Inggris, Indonesia, Jepang, Arab).",
              },
              translation: {
                type: "string",
                description: "The translated text.",
              },
              romanization: {
                type: "string",
                description: "Transliteration/romanization if the target script is non-Latin (empty string otherwise).",
              },
            },
            required: ["detectedLanguage", "translation", "romanization"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw);
      res.json({
        detectedLanguage: typeof parsed.detectedLanguage === "string" ? parsed.detectedLanguage : "",
        translation: typeof parsed.translation === "string" ? parsed.translation : "",
        romanization: typeof parsed.romanization === "string" ? parsed.romanization : "",
      });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Multimodal OCR for scanned PDFs and images -> clean editable text / markdown
  app.post("/api/ocr", async (req: Request, res: Response) => {
    const base64Data = typeof req.body?.base64Data === "string" ? req.body.base64Data : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "";
    const outputFormat = req.body?.outputFormat === "markdown" ? "markdown" : "text";
    const languageHint = sanitizeLangLabel(req.body?.languageHint);

    if (!base64Data) {
      res.status(400).json({ error: "Data file tidak boleh kosong." });
      return;
    }
    if (base64Data.length > MAX_OCR_BASE64_BYTES) {
      res.status(400).json({ error: "Ukuran file terlalu besar untuk OCR (maksimal 12 MB)." });
      return;
    }
    if (!ALLOWED_OCR_MIMES.has(mimeType)) {
      res.status(400).json({ error: "Format file tidak didukung untuk OCR. Gunakan PNG, JPG, WEBP, GIF, atau PDF." });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "Kunci API Gemini belum tersedia di panel Settings > Secrets." });
      return;
    }

    const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
    const blockType = normalizedMime === "application/pdf" ? "document" : "image";

    const promptParts = [
      "Extract all visible text from this file accurately, preserving reading order, headings, lists, and tables.",
      outputFormat === "markdown"
        ? "Format the extracted output as clean Markdown (use # for headings, | tables | for tabular data, and - for bullet lists)."
        : "Format the extracted output as clean plain text with natural paragraph breaks and line breaks.",
      languageHint ? `Language hint: ${languageHint}.` : "",
      "Output ONLY the extracted text without intro or commentary.",
    ].filter(Boolean);

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: [
          {
            type: blockType,
            mime_type: normalizedMime,
            data: base64Data,
          },
          {
            type: "text",
            text: promptParts.join(" "),
          },
        ],
        generation_config: { thinking_level: "low" },
        store: false,
      });

      const extracted = interaction.output_text || "";
      res.json({ text: extracted });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // Vector PDF compression via Ghostscript (preserves 100% selectable text, vectors, fonts, links)
  app.post("/api/compress-pdf", async (req: Request, res: Response) => {
    const base64Data = typeof req.body?.base64Data === "string" ? req.body.base64Data : "";
    const level = typeof req.body?.level === "string" ? req.body.level : "ebook";
    if (!base64Data) {
      res.status(400).json({ error: "Data PDF kosong." });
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
