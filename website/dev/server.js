// Lokale Vorschau der Website MIT Download-Funktion (ohne Vercel-Konto):
//   cd website; node dev/server.js        → http://127.0.0.1:4321
// Liefert die Seiten aus und leitet /api/release und /download an dieselben Funktionen wie bei Vercel.
// Wird nicht veröffentlicht (.vercelignore).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GET as release } from "../api/release.js";
import { GET as download } from "../api/download.js";
import { GET as deckRelease } from "../api/darkdeck/release.js";
import { GET as deckDownload } from "../api/darkdeck/download.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT ?? 4321);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
};
const ROUTES = { "/api/release": release, "/download": download, "/api/download": download, "/api/darkdeck/release": deckRelease, "/darkdeck/download": deckDownload };

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  try {
    if (ROUTES[path]) return await send(res, await ROUTES[path](new Request(`http://localhost${req.url}`)));
    // Wie Vercel mit „cleanUrls“: /impressum → impressum.html, /en/ → en/index.html, *.html → ohne Endung
    if (path.endsWith(".html")) {
      res.writeHead(308, { Location: path.replace(/(index)?\.html$/, "") });
      return res.end();
    }
    const rel = decodeURIComponent(path).replace(/\/$/, "/index.html") || "/index.html";
    const file = normalize(join(ROOT, extname(rel) ? rel : `${rel}.html`));
    if (!file.startsWith(ROOT) || /[\\/](api|dev)[\\/]/.test(file.slice(ROOT.length))) throw new Error("verboten");
    // /darkdeck → darkdeck/index.html, wenn es keine darkdeck.html gibt
    const body = await readFile(file).catch(() => readFile(file.replace(/\.html$/, "/index.html")));
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    // Gestaltete 404-Seite wie bei Vercel (404.html)
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(await readFile(join(ROOT, "404.html")).catch(() => "Nicht gefunden"));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`DARKCORE-Website: http://127.0.0.1:${PORT}`));
