// Tests für die Versions-Erkennung der Website:  cd website; node --test dev/
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwnInstaller, parseLatest } from "../api/_lib/release.js";

const URL_103 = "https://github.com/LittleDarkiii/DarkCore-Releases/releases/download/v1.0.3/DARKCORE_1.0.3_x64-setup.exe";
const sample = (url = URL_103, version = "1.0.3") => ({
  version,
  notes: "Behoben: Cover",
  pub_date: "2026-11-21T04:07:59Z",
  platforms: { "windows-x86_64": { signature: "x", url } },
});

test("liest Version, Datei und Datum aus latest.json", () => {
  const r = parseLatest(sample());
  assert.equal(r.version, "1.0.3");
  assert.equal(r.fileName, "DARKCORE_1.0.3_x64-setup.exe");
  assert.equal(r.pubDate, "2026-11-21T04:07:59Z");
  assert.equal(r.url, URL_103);
});

test("akzeptiert zukünftige Versionen ohne Änderung", () => {
  const url = "https://github.com/LittleDarkiii/DarkCore-Releases/releases/download/v2.10.0/DARKCORE_2.10.0_x64-setup.exe";
  assert.equal(parseLatest(sample(url, "2.10.0")).version, "2.10.0");
});

test("leitet nur auf eigene Installer weiter", () => {
  assert.equal(isOwnInstaller(URL_103), true);
  assert.equal(isOwnInstaller("https://evil.example/DARKCORE.exe"), false);
  assert.equal(isOwnInstaller("https://github.com/someone/else/releases/download/v1.0.3/DARKCORE.exe"), false);
  assert.equal(isOwnInstaller(URL_103.replace(".exe", ".zip")), false);
  assert.equal(isOwnInstaller(URL_103.replace("v1.0.3/", "v1.0.3/../../")), false);
  assert.throws(() => parseLatest(sample("https://evil.example/x.exe")));
  assert.throws(() => parseLatest({ version: "kaputt" }));
  assert.throws(() => parseLatest(null));
});
