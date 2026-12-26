const ALLOWED_ORIGINS = new Set([
  "https://pyrowedu.web.app",
  "https://pyrow-edu.web.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

export function getCorsHeaders(req?: Request) {
  const origin = req?.headers.get("Origin") ?? "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://pyrowedu.web.app";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const corsHeaders = getCorsHeaders();

export function jsonResponse(data: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

export function errorResponse(message: string, status = 400, req?: Request) {
  return jsonResponse({ error: message }, status, req);
}