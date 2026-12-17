// Prüft assets/changelog.json: vollständig, sortiert und sauber geschrieben (Umlaute statt „ae/oe/ue“).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("../assets/changelog.json", import.meta.url), "utf8"));
const versions = data.versions;
const num = (v) => v.split(".").map(Number);
const newer = (a, b) => {
  const [x, y] = [num(a), num(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

test("jede Version hat Datum und Texte auf Deutsch und Englisch", () => {
  assert.ok(versions.length > 0);
  for (const v of versions) {
    assert.match(v.version, /^\d+\.\d+\.\d+$/, v.version);
    assert.match(v.date, /^\d{4}-\d{2}-\d{2}$/, v.version);
    for (const lang of ["de", "en"]) {
      assert.ok(Array.isArray(v[lang]) && v[lang].length > 0, `${v.version} ${lang}`);
      for (const t of v[lang]) assert.ok(typeof t === "string" && t.trim().length > 10, `${v.version} ${lang}`);
    }
  }
});

test("neueste Version zuerst, keine doppelten", () => {
  const seen = new Set();
  for (let i = 0; i < versions.length; i++) {
    assert.ok(!seen.has(versions[i].version), `doppelt: ${versions[i].version}`);
    seen.add(versions[i].version);
    if (i > 0) assert.ok(newer(versions[i - 1].version, versions[i].version), `${versions[i - 1].version} vor ${versions[i].version}`);
  }
});

test("deutsche Texte mit echten Umlauten", () => {
  const ascii = /\b(fuer|ueber|aehnlich\w*|zaehl\w*|laeuft|waehl\w*|kuenstler\w*|hoer\w*|eintraege|geloescht|schliessen|groesse|koennen|moeglich)\b/i;
  for (const v of versions) for (const t of v.de) assert.ok(!ascii.test(t), `${v.version}: ${t}`);
});
