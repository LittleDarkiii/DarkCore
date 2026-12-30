// Tests für DarkDeck: Versions-Erkennung, Download-Weiterleitung und Seiten
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fetchDarkDeck, versionFrom } from "../api/_lib/darkdeck.js";
import { GET as release } from "../api/darkdeck/release.js";
import { GET as download } from "../api/darkdeck/download.js";

const repo = "konto/deck";
const answer = (status, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers) });
const tag = (v) => answer(302, { location: `https://github.com/${repo}/releases/tag/${v}` });
const exe = answer(200, { "content-length": "4990880", "last-modified": "Wed, 30 Dec 2026 14:28:05 GMT" });
const run = (...answers) => {
  const urls = [];
  return fetchDarkDeck({ repo, request: async (url) => (urls.push(url), answers.shift()) }).then((r) => ({ r, urls }));
};

test("Release mit Installer: Version, Datei, Größe und Datum", async () => {
  const { r, urls } = await run(tag("v1.0.0"), exe);
  assert.deepEqual(r, {
    version: "1.0.0", fileName: "DarkDeck_1.0.0_x64-setup.exe", size: 4990880, pubDate: "2026-12-30T14:28:05.000Z",
    url: "https://github.com/konto/deck/releases/download/v1.0.0/DarkDeck_1.0.0_x64-setup.exe",
  });
  assert.equal(urls[1], r.url);
});

test("kommt bald: kein Repository, kein Release, Installer fehlt oder heißt anders", async () => {
  assert.equal((await run(answer(404))).r, null);
  assert.equal((await run(answer(302, { location: `https://github.com/${repo}/releases` }))).r, null);
  assert.equal((await run(tag("v1.0.0"), answer(404))).r, null);
});

test("Störung bei GitHub ist nicht „kommt bald“", async () => {
  await assert.rejects(run(answer(500)));
  await assert.rejects(run(answer(429)));
  await assert.rejects(run(tag("v1.0.0"), answer(503)));
});

test("nur saubere Tags aus dem eigenen Repository", () => {
  assert.equal(versionFrom(`https://github.com/${repo}/releases/tag/v2.10.3`, repo), "2.10.3");
  for (const bad of ["https://evil.example/releases/tag/v1.0.0", "https://github.com/konto/anderes/releases/tag/v1.0.0",
    `https://github.com/${repo}/releases/tag/v1.0.0/../../x`, `https://github.com/${repo}/releases/tag/v1.0.0-beta`, null])
    assert.equal(versionFrom(bad, repo), null, String(bad));
});

test("Adressen: ohne Release zurück zur Seite in der richtigen Sprache", async (t) => {
  t.mock.method(globalThis, "fetch", async () => answer(404));
  assert.deepEqual(await (await release()).json(), { available: false });
  const to = async (q) => (await download(new Request(`http://localhost/darkdeck/download${q}`))).headers.get("location");
  assert.equal(await to(""), "/darkdeck#download");
  assert.equal(await to("?lang=en"), "/en/darkdeck#download");
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  assert.equal((await release()).status, 502);
  assert.equal(await to(""), "/darkdeck#download");
});

const root = new URL("../", import.meta.url);
const PAGES = ["darkdeck/index.html", "darkdeck/datenschutz.html", "darkdeck/nutzungsbedingungen.html", "en/darkdeck/index.html", "en/darkdeck/privacy.html", "en/darkdeck/terms.html"];
test("Seiten: alle internen Links und Dateien gibt es, nur absolute Pfade", () => {
  for (const page of PAGES) {
    const html = readFileSync(new URL(page, root), "utf8");
    for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https:|mailto:|#|\/_vercel\/|\/darkdeck\/download)/.test(link)) {
        if (link.startsWith("#")) assert.ok(html.includes(`id="${link.slice(1)}"`), `${page}: ${link}`);
        continue;
      }
      assert.ok(link.startsWith("/"), `${page}: ${link}`);
      const path = link.slice(1).replace(/[?#].*$/, "");
      const files = /\.\w+$/.test(path) ? [path] : [`${path}.html`, `${path.replace(/\/$/, "")}${path ? "/" : ""}index.html`];
      assert.ok(files.some((f) => existsSync(new URL(f, root))), `${page}: ${link}`);
    }
  }
});
