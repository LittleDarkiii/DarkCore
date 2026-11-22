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

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT ?? 4321);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};
const ROUTES = { "/api/release": release, "/download": download, "/api/download": download };

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  try {
    if (ROUTES[path]) return await send(res, await ROUTES[path](new Request(`http://localhost${req.url}`)));
    const file = normalize(join(ROOT, path === "/" ? "index.html" : decodeURIComponent(path)));
    if (!file.startsWith(ROOT) || /[\\/](api|dev)[\\/]/.test(file.slice(ROOT.length))) throw new Error("verboten");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Nicht gefunden");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`DARKCORE-Website: http://127.0.0.1:${PORT}`));
