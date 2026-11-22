// GET /download → startet den Download des aktuellen Windows-Installers.
// Leitet direkt auf die Installer-Datei des neuesten GitHub-Releases weiter. Der Browser lädt die Datei,
// ohne dass eine GitHub-Seite geöffnet wird. Ist latest.json nicht erreichbar, geht es zur Release-Seite.
import { fetchLatest, RELEASES_PAGE } from "./_lib/release.js";

function redirect(location, cache) {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store", ...cache, "X-Robots-Tag": "noindex" },
  });
}

export async function GET() {
  try {
    const { url } = await fetchLatest();
    // Nur im CDN kurz merken (5 Min.) – Browser fragen jedes Mal neu, damit nie ein alter Link hängen bleibt.
    return redirect(url, { "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" });
  } catch (e) {
    console.error("download:", e instanceof Error ? e.message : e);
    return redirect(RELEASES_PAGE);
  }
}
