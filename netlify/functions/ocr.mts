import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MODEL,
  NETLIFY_MAX_OCR_BASE64_BYTES,
  buildOcrPrompt,
  getApiErrorInfo,
  validateOcrPayload,
} from "../../shared/ai.ts";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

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

  const parsed = validateOcrPayload(body, NETLIFY_MAX_OCR_BASE64_BYTES, "4 MB");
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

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

    return new Response(JSON.stringify({ text: interaction.output_text || "" }), {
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
  path: "/api/ocr",
};
