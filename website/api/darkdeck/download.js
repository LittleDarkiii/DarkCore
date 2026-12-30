// GET /darkdeck/download → Download des aktuellen DarkDeck-Installers.
// Gibt es noch kein Release oder antwortet GitHub nicht, geht es zurück zum Download-Bereich, der den Stand erklärt.
import { fetchDarkDeck } from "../_lib/darkdeck.js";

const redirect = (location, headers) =>
  new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...headers } });

export async function GET(request) {
  const page = new URL(request.url).searchParams.get("lang") === "en" ? "/en/darkdeck#download" : "/darkdeck#download";
  try {
    const found = await fetchDarkDeck();
    return found ? redirect(found.url, { "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" }) : redirect(page);
  } catch (e) {
    console.error("darkdeck/download:", e instanceof Error ? e.message : e);
    return redirect(page);
  }
}
