// Tests für den Feedback-Endpunkt:  cd website; node --test dev/
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildEmail, contactEmail, createRateLimiter, validateFeedback } from "../api/_lib/feedback.js";

const valid = (extra = {}) => ({
  category: "feature",
  message: "Bitte eine Steam-Deck-Ansicht einbauen.",
  contact: "",
  version: "1.10.0",
  lang: "de",
  website: "",
  elapsedMs: 8000,
  ...extra,
});

test("nimmt gültiges Feedback an und übernimmt nur die erlaubten Felder", () => {
  const r = validateFeedback(valid({ os: "Windows 10", hostname: "PC-1" }));
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.data).sort(), ["category", "contact", "lang", "message", "version"]);
});

test("prüft Kategorie und Länge", () => {
  assert.deepEqual(validateFeedback(valid({ category: "spam" })), { ok: false, error: "invalid" });
  assert.deepEqual(validateFeedback(valid({ message: "zu kurz" })), { ok: false, error: "length" });
  assert.deepEqual(validateFeedback(valid({ message: "x".repeat(2001) })), { ok: false, error: "length" });
  assert.equal(validateFeedback(valid({ message: "x".repeat(2000) })).ok, true);
  assert.deepEqual(validateFeedback(valid({ contact: "a".repeat(121) })), { ok: false, error: "length" });
  assert.equal(validateFeedback(null).ok, false);
});

test("erkennt Spam still: Honigtopf, zu schnell, viele Links", () => {
  assert.equal(validateFeedback(valid({ website: "http://spam" })).spam, true);
  assert.equal(validateFeedback(valid({ elapsedMs: 500 })).spam, true);
  assert.equal(validateFeedback(valid({ elapsedMs: undefined })).spam, true);
  assert.equal(validateFeedback(valid({ message: "https://a.de https://b.de https://c.de https://d.de" })).spam, true);
});

test("entfernt Steuerzeichen, behält Zeilenumbrüche, ungültige Version wird neutral", () => {
  const r = validateFeedback(valid({ message: "Zeile 1\r\nZeile\u0007 2 lang genug", contact: "a\nb", version: "<script>" }));
  assert.equal(r.data.message, "Zeile 1\nZeile 2 lang genug");
  assert.equal(r.data.contact, "a b");
  assert.equal(r.data.version, "unbekannt");
});

test("baut die E-Mail als reinen Text und erkennt Antwortadressen", () => {
  const { subject, text } = buildEmail({ category: "bug", message: "Absturz beim Start\nDetails", contact: "", version: "1.10.0", lang: "en" });
  assert.equal(subject, "[DARKCORE] Fehlerbericht: Absturz beim Start");
  assert.match(text, /Kontakt:\s+– \(keine Angabe\)/);
  assert.equal(contactEmail("max@example.com"), "max@example.com");
  assert.equal(contactEmail("Discord: max#1234"), null);
});

test("begrenzt auf 5 Nachrichten pro Stunde und Absender", () => {
  const allow = createRateLimiter();
  for (let i = 0; i < 5; i++) assert.equal(allow("1.2.3.4", 1000 + i), true);
  assert.equal(allow("1.2.3.4", 2000), false);
  assert.equal(allow("5.6.7.8", 2000), true);
  assert.equal(allow("1.2.3.4", 1000 + 60 * 60 * 1000 + 10), true);
});
