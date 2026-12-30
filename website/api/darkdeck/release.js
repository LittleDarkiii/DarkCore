// GET /api/darkdeck/release → Stand von DarkDeck für die Anzeige auf /darkdeck.
// { available: true, version, fileName, size, pubDate } · { available: false } (kommt bald) · 502 (GitHub nicht erreichbar)
import { fetchDarkDeck } from "../_lib/darkdeck.js";

// „Kommt bald“ nur kurz merken, damit das erste Release schnell erscheint
const CACHE_OK = "public, s-maxage=600, stale-while-revalidate=86400";
const CACHE_SOON = "public, s-maxage=120";

const json = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "X-Robots-Tag": "noindex", ...headers } });

export async function GET() {
  try {
    const found = await fetchDarkDeck();
    if (!found) return json(200, { available: false }, { "Cache-Control": "no-cache", "CDN-Cache-Control": CACHE_SOON });
    const { version, fileName, size, pubDate } = found;
    return json(200, { available: true, version, fileName, size, pubDate }, { "Cache-Control": "public, max-age=300", "CDN-Cache-Control": CACHE_OK });
  } catch (e) {
    console.error("darkdeck/release:", e instanceof Error ? e.message : e);
    return json(502, { error: "Versionsangaben sind gerade nicht erreichbar." }, { "Cache-Control": "no-store" });
  }
}
