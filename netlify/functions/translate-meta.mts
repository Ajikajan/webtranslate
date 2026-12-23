import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MODEL,
  buildTranslateInput,
  buildTranslateInstruction,
  getApiErrorInfo,
  stripWrappingTextTags,
  validateTranslatePayload,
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

  const parsed = validateTranslatePayload(body);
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
    const result = JSON.parse(raw) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        detectedLanguage: typeof result.detectedLanguage === "string" ? result.detectedLanguage : "",
        translation:
          typeof result.translation === "string" ? stripWrappingTextTags(result.translation) : "",
        romanization: typeof result.romanization === "string" ? result.romanization : "",
      }),
      { status: 200, headers: JSON_HEADERS }
    );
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
  path: "/api/translate-meta",
};
