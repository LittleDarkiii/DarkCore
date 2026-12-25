// DARKCORE Cover-Dienst
// Leitet Cover-Anfragen der DARKCORE-App an SteamGridDB weiter und hängt dabei den API-Schlüssel des
// Entwicklers an. Der Schlüssel liegt nur als geheime Umgebungsvariable SGDB_API_KEY bei Vercel.
//
// Nur diese Anfragen sind erlaubt (genau die, die DARKCORE braucht):
//   GET /v2/search/autocomplete/<Spielname>   → passende Spiele
//   GET /v2/grids/game/<Spiel-ID>             → Hochformat-Cover dieses Spiels
//   GET /v2/heroes|logos|icons/game/<Spiel-ID> → Hintergrund, Logo oder Symbol dieses Spiels
// Antworten werden im Vercel-CDN zwischengespeichert, damit SteamGridDB möglichst selten gefragt wird.

const SGDB = "https://www.steamgriddb.com/api/v2";
const MAX_TERM = 100;
// Erfolgreiche Antworten: Browser/App 1 h, CDN 7 Tage (+1 Tag veraltet ausliefern, während neu geladen wird)
const CACHE_OK = { "Cache-Control": "public, max-age=3600", "CDN-Cache-Control": "public, s-maxage=604800, stale-while-revalidate=86400" };
// „Nichts gefunden“ kurz merken, damit wiederholte Fehlschläge SteamGridDB nicht belasten
const CACHE_MISS = { "Cache-Control": "public, max-age=600", "CDN-Cache-Control": "public, s-maxage=86400" };

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

const fail = (status, message, headers = { "Cache-Control": "no-store" }) => json(status, { success: false, errors: [message] }, headers);

async function askSgdb(path, key) {
  const response = await fetch(SGDB + path, {
    headers: { Authorization: `Bearer ${key}`, "User-Agent": "DARKCORE-Cover-Service/1.0" },
    signal: AbortSignal.timeout(10000),
  });
  let body = null;
  try {
    body = await response.json();
  } catch {
    /* keine JSON-Antwort */
  }
  return { status: response.status, body };
}

export async function GET(request) {
  // trim(): beim Einfügen rutschen leicht Leerzeichen oder Zeilenumbrüche mit
  const key = (process.env.SGDB_API_KEY ?? "").trim();
  if (!key) return fail(503, "Cover-Dienst ist noch nicht eingerichtet");

  // Nur die DARKCORE-App bedienen (einfacher Schutz gegen zufällige Fremdnutzung)
  const agent = request.headers.get("user-agent") ?? "";
  if (!agent.startsWith("DARKCORE/")) return fail(403, "Nur für die DARKCORE-App");

  const url = new URL(request.url);
  const op = url.searchParams.get("op");

  if (op === "search") {
    const term = (url.searchParams.get("term") ?? "").trim();
    if (!term || term.length > MAX_TERM) return fail(400, "Ungültiger Spielname");
    const { status, body } = await askSgdb(`/search/autocomplete/${encodeURIComponent(term)}`, key);
    if (status === 200 && body?.success) {
      const data = (body.data ?? []).slice(0, 20).map((g) => ({ id: g.id, name: g.name }));
      return json(200, { success: true, data }, data.length ? CACHE_OK : CACHE_MISS);
    }
    return upstreamError(status, body);
  }

  if (op === "heroes" || op === "logos" || op === "icons") {
    const id = url.searchParams.get("id") ?? "";
    if (!/^\d{1,10}$/.test(id)) return fail(400, "Ungültige Spiel-ID");
    const { status, body } = await askSgdb(`/${op}/game/${id}?types=static&nsfw=false&humor=false`, key);
    if (status === 200 && body?.success) {
      const data = (body.data ?? []).slice(0, 6).map((g) => ({ id: g.id, url: g.url, thumb: g.thumb }));
      return json(200, { success: true, data }, data.length ? CACHE_OK : CACHE_MISS);
    }
    return upstreamError(status, body);
  }

  if (op === "grids") {
    const id = url.searchParams.get("id") ?? "";
    if (!/^\d{1,10}$/.test(id)) return fail(400, "Ungültige Spiel-ID");
    // Feste, sichere Filter: Hochformat, statisch, ohne NSFW/Humor – unabhängig davon, was angefragt wird
    const query = "dimensions=600x900,342x482&types=static&nsfw=false&humor=false";
    const { status, body } = await askSgdb(`/grids/game/${id}?${query}`, key);
    if (status === 200 && body?.success) {
      const data = (body.data ?? []).slice(0, 12).map((g) => ({ id: g.id, url: g.url, thumb: g.thumb }));
      return json(200, { success: true, data }, data.length ? CACHE_OK : CACHE_MISS);
    }
    if (status === 404) return json(404, { success: false, errors: ["Spiel nicht gefunden"] }, CACHE_MISS);
    return upstreamError(status, body);
  }

  return fail(404, "Unbekannte Anfrage");
}

function upstreamError(status, body) {
  if (status === 404) return json(404, { success: false, errors: ["Nichts gefunden"] }, CACHE_MISS);
  if (status === 429) return fail(429, "Zu viele Anfragen – bitte später erneut versuchen");
  if (status === 401 || status === 403) {
    // Nur Status und Länge protokollieren – niemals den Schlüssel selbst
    const reason = body ? JSON.stringify(body.errors ?? body).slice(0, 200) : "keine JSON-Antwort (evtl. Bot-Schutz)";
    console.error(`SteamGridDB lehnt ab: Status ${status}, Schlüssellänge ${(process.env.SGDB_API_KEY ?? "").trim().length}, Grund: ${reason}`);
    return fail(502, "Cover-Dienst: Schlüssel ungültig");
  }
  return fail(502, `SteamGridDB nicht erreichbar (Status ${status})`);
}
