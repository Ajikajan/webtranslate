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

  // Ghostscript is unavailable in Netlify's serverless runtime; return 501 so the client
  // seamlessly falls back to lossless pdf-lib object-stream optimization in the browser.
  return new Response(
    JSON.stringify({
      unavailable: true,
      error: "Ghostscript tidak tersedia di Netlify. Aplikasi otomatis memakai kompresi lokal browser.",
    }),
    { status: 501, headers: JSON_HEADERS }
  );
};

export const config = {
  path: "/api/compress-pdf",
};
