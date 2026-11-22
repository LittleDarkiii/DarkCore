// Aktuelle DARKCORE-Version ermitteln – für Download-Button und Versionsanzeige der Website.
//
// Quelle ist dieselbe Datei, die auch die App für Updates abfragt: latest.json im neuesten
// GitHub-Release. So gibt es nur EINE Wahrheit: Was `scripts/release.ps1` veröffentlicht, zeigt die
// Website automatisch an – ohne Links von Hand anzupassen.
//
// Dateien mit „_“ am Anfang werden von Vercel nicht als eigene Adresse veröffentlicht.

export const REPO = "LittleDarkiii/DarkCore-Releases";
export const LATEST_JSON = `https://github.com/${REPO}/releases/latest/download/latest.json`;
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const ASSET_PREFIX = `https://github.com/${REPO}/releases/download/`;
const USER_AGENT = "DARKCORE-Website/1.0";

/** Nur Installer aus unserem eigenen Release-Repository werden akzeptiert. */
export function isOwnInstaller(url) {
  return (
    typeof url === "string" &&
    url.startsWith(ASSET_PREFIX) &&
    /^v\d+\.\d+\.\d+[^/]*\/[A-Za-z0-9._-]+\.exe$/.test(url.slice(ASSET_PREFIX.length))
  );
}

/** latest.json in die Angaben umwandeln, die die Website braucht. Wirft bei ungültigen Daten. */
export function parseLatest(data) {
  const version = typeof data?.version === "string" ? data.version.replace(/^v/, "") : "";
  const url = data?.platforms?.["windows-x86_64"]?.url;
  if (!/^\d+\.\d+\.\d+/.test(version) || !isOwnInstaller(url)) {
    throw new Error("latest.json enthält keine gültige Windows-Version");
  }
  const pubDate = typeof data.pub_date === "string" && !Number.isNaN(Date.parse(data.pub_date)) ? data.pub_date : null;
  return {
    version,
    pubDate,
    notes: typeof data.notes === "string" ? data.notes.slice(0, 600) : "",
    fileName: decodeURIComponent(url.split("/").pop()),
    url,
  };
}

export async function fetchLatest() {
  const response = await fetch(LATEST_JSON, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`latest.json: HTTP ${response.status}`);
  return parseLatest(await response.json());
}

/** Dateigröße des Installers (Bytes) oder null, wenn GitHub sie nicht meldet. */
export async function fetchSize(url) {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    const size = Number(response.headers.get("content-length"));
    return response.ok && Number.isFinite(size) && size > 0 ? size : null;
  } catch {
    return null;
  }
}
