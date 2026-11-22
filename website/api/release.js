// GET /api/release → Angaben zur aktuellen DARKCORE-Version (für die Anzeige auf der Website).
// Antwort: { version, pubDate, notes, fileName, size, format, downloadUrl }
import { fetchLatest, fetchSize } from "./_lib/release.js";

// Vercel-CDN: 10 Minuten frisch, danach bis zu 1 Tag die alte Antwort zeigen, während neu geladen wird.
// Ein neues Release erscheint also spätestens nach etwa 10 Minuten auf der Website.
const CACHE_OK = { "Cache-Control": "public, max-age=300", "CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" };

function json(status, body, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

export async function GET() {
  try {
    const latest = await fetchLatest();
    const size = await fetchSize(latest.url);
    return json(
      200,
      {
        version: latest.version,
        pubDate: latest.pubDate,
        notes: latest.notes,
        fileName: latest.fileName,
        size,
        format: "Windows-Installer (.exe, 64-Bit)",
        downloadUrl: "/download",
      },
      CACHE_OK,
    );
  } catch (e) {
    console.error("release:", e instanceof Error ? e.message : e);
    return json(502, { error: "Versionsangaben sind gerade nicht erreichbar." }, { "Cache-Control": "no-store" });
  }
}
