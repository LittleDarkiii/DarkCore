// Aktuelle DarkDeck-Version ermitteln – für den Download-Bereich auf /darkdeck.
//
// DarkDeck hat (anders als DARKCORE) keine latest.json, weil die App sich nicht selbst aktualisiert.
// Darum gilt: Der Tag des neuesten GitHub-Releases (v1.0.0) bestimmt die Version, der Installer muss
// DarkDeck_<Version>_x64-setup.exe heißen. Ob die Datei wirklich da ist, wird geprüft.

/** ► Einzige Stelle für das Repository. Steht das endgültige fest, nur diese Zeile ändern. */
export const REPO = "LittleDarkiii/DarkDeck-Releases";

const USER_AGENT = "DARKCORE-Website/1.0";
const ask = (url, method, redirect) => fetch(url, { method, redirect, headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });

/** Version aus der Weiterleitung von /releases/latest, sonst null. Nur Tags aus dem eigenen Repository zählen. */
export function versionFrom(location, repo = REPO) {
  const prefix = `https://github.com/${repo}/releases/tag/`;
  if (typeof location !== "string" || !location.startsWith(prefix)) return null;
  return /^v(\d+\.\d+\.\d+)$/.exec(location.slice(prefix.length))?.[1] ?? null;
}

/**
 * { version, fileName, url, size, pubDate } oder null, solange es noch nichts zum Herunterladen gibt
 * (Repository fehlt, kein Release, Installer noch nicht hochgeladen). Wirft, wenn GitHub nicht richtig antwortet.
 */
export async function fetchDarkDeck({ repo = REPO, name = "DarkDeck", request = ask } = {}) {
  const latest = await request(`https://github.com/${repo}/releases/latest`, "HEAD", "manual");
  if (latest.status === 404) return null;
  if (latest.status < 300 || latest.status > 399) throw new Error(`releases/latest: HTTP ${latest.status}`);
  const version = versionFrom(latest.headers.get("location"), repo);
  if (!version) return null;

  const fileName = `${name}_${version}_x64-setup.exe`;
  const url = `https://github.com/${repo}/releases/download/v${version}/${fileName}`;
  const file = await request(url, "HEAD", "follow");
  if (file.status === 404) return null;
  if (!file.ok) throw new Error(`Installer: HTTP ${file.status}`);
  const size = Number(file.headers.get("content-length"));
  const date = Date.parse(file.headers.get("last-modified") ?? "");
  return { version, fileName, url, size: size > 0 ? size : null, pubDate: Number.isNaN(date) ? null : new Date(date).toISOString() };
}
