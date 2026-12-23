import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MODEL,
  NETLIFY_MAX_OCR_BASE64_BYTES,
  buildTranslateImagePrompt,
  getApiErrorInfo,
  normalizeImageTranslationResult,
  validateTranslateImagePayload,
} from "../../shared/ai.ts";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const RESPONSE_SCHEMA = {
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
};

let cachedAi: GoogleGenAI | null = null;
let cachedKey = "";

function getAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAi || cachedKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedKey = apiKey;
  }
  return cachedAi;
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Metode tidak diizinkan." }), {
      status: 405,
      headers: { ...JSON_HEADERS, Allow: "POST" },
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Body JSON tidak valid." }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }

  const parsed = validateTranslateImagePayload(body, NETLIFY_MAX_OCR_BASE64_BYTES, "4 MB");
  if (!parsed.ok) {
    return new Response(JSON.stringify({ error: parsed.error }), {
      status: parsed.status,
      headers: JSON_HEADERS,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: "Kunci API Gemini belum diatur di Environment variables Netlify (GEMINI_API_KEY).",
      }),
      { status: 500, headers: JSON_HEADERS }
    );
  }

  const ai = getAiClient(apiKey);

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
        schema: RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim() || "{}";
    let rawJson: unknown = {};
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      return new Response(
        JSON.stringify({ error: "Hasil scan gambar tidak dapat dibaca. Coba foto ulang lebih jelas." }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    const result = normalizeImageTranslationResult(rawJson);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: JSON_HEADERS,
    });
  } catch (err) {
    const info = getApiErrorInfo(
      err,
      Boolean(apiKey),
      "Kunci API Gemini belum diatur di Environment variables Netlify (GEMINI_API_KEY)."
    );
    return new Response(JSON.stringify({ error: info.message }), {
      status: info.status,
      headers: JSON_HEADERS,
    });
  }
};

export const config = {
  path: "/api/translate-image",
};
