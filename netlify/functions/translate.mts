import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MODEL,
  buildTranslateInstruction,
  getApiErrorInfo,
  validateTranslatePayload,
} from "../../shared/ai.ts";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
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
  if (req.method === "HEAD" || req.method === "GET") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Metode tidak diizinkan." }), {
      status: 405,
      headers: { ...JSON_HEADERS, Allow: "POST, HEAD, GET" },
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

  const ai = getAiClient(apiKey);

  const systemInstruction = buildTranslateInstruction(
    parsed.sourceLang,
    parsed.targetLang,
    parsed.tone,
    false
  );

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      const onAbort = () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      req.signal.addEventListener("abort", onAbort, { once: true });

      safeEnqueue(": ok\n\n");

      try {
        const aiStream = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: parsed.text,
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        });

        let sentAnyText = false;
        for await (const event of aiStream) {
          if (closed || req.signal.aborted) break;
          if (
            event.event_type === "step.delta" &&
            event.delta?.type === "text" &&
            event.delta.text
          ) {
            sentAnyText = true;
            safeEnqueue(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
          }
        }

        if (!closed && !req.signal.aborted) {
          if (!sentAnyText) {
            safeEnqueue(
              `data: ${JSON.stringify({ error: "Model tidak mengembalikan teks terjemahan. Silakan coba lagi." })}\n\n`
            );
          } else {
            safeEnqueue(`data: ${JSON.stringify({ done: true })}\n\n`);
          }
        }
      } catch (err) {
        const info = getApiErrorInfo(
          err,
          Boolean(apiKey),
          "Kunci API Gemini belum diatur di Environment variables Netlify (GEMINI_API_KEY)."
        );
        if (!closed && !req.signal.aborted) {
          safeEnqueue(`data: ${JSON.stringify({ error: info.message })}\n\n`);
        }
      } finally {
        req.signal.removeEventListener("abort", onAbort);
        safeClose();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
};

export const config = {
  path: "/api/translate",
};
