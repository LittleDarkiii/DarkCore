// Feedback aus der DARKCORE-App: prüfen, gegen Spam schützen und als E-Mail zustellen.
//
// Datensparsam: Übertragen werden nur Kategorie, Text, freiwillige Kontaktangabe, DARKCORE-Version und Sprache.
// Gespeichert wird hier nichts. Die IP-Adresse wird nur gekürzt-gehasht im Arbeitsspeicher für die
// Mengenbegrenzung genutzt und nach spätestens einer Stunde verworfen.
//
// Zustellung über Resend (https://resend.com). Benötigte Umgebungsvariablen bei Vercel:
//   RESEND_API_KEY  – API-Schlüssel (geheim)
//   FEEDBACK_TO     – Empfängeradresse
//   FEEDBACK_FROM   – optional, verifizierter Absender (Standard: onboarding@resend.dev)

import { createHash } from "node:crypto";

export const CATEGORIES = { feature: "Feature-Wunsch", bug: "Fehlerbericht", other: "Feedback" };
export const LIMITS = { messageMin: 10, messageMax: 2000, contactMax: 120, bodyMax: 8 * 1024, minFillMs: 3000 };
export const RATE = { perHour: 5, windowMs: 60 * 60 * 1000 };

/** Steuerzeichen entfernen (Zeilenumbrüche und Tabs bleiben im Nachrichtentext erhalten) */
function clean(text, keepNewlines) {
  const s = String(text ?? "").replace(/\r\n?/g, "\n");
  return (keepNewlines ? s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "") : s.replace(/[\u0000-\u001F\u007F]/g, " ")).trim();
}

/**
 * Eingang prüfen. Gibt { ok: true, data } oder { ok: false, error, spam? } zurück.
 * `spam: true` = still verwerfen (der Absender bekommt trotzdem „ok“, damit Bots nichts lernen).
 */
export function validateFeedback(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "invalid" };
  // Honigtopf: unsichtbares Feld, das nur Bots ausfüllen
  if (typeof input.website === "string" && input.website.trim() !== "") return { ok: false, error: "invalid", spam: true };
  // Zu schnell abgeschickt (Formular wird von Menschen nicht in unter 3 Sekunden ausgefüllt)
  if (typeof input.elapsedMs !== "number" || !Number.isFinite(input.elapsedMs) || input.elapsedMs < LIMITS.minFillMs) {
    return { ok: false, error: "invalid", spam: true };
  }
  const category = typeof input.category === "string" && input.category in CATEGORIES ? input.category : null;
  if (!category) return { ok: false, error: "invalid" };
  const message = clean(input.message, true);
  if (message.length < LIMITS.messageMin || message.length > LIMITS.messageMax) return { ok: false, error: "length" };
  const contact = clean(input.contact, false);
  if (contact.length > LIMITS.contactMax) return { ok: false, error: "length" };
  const version = typeof input.version === "string" && /^\d+\.\d+\.\d+$/.test(input.version) ? input.version : "unbekannt";
  const lang = input.lang === "en" ? "en" : "de";
  // Viele Links = fast immer Spam
  if ((message.match(/https?:\/\//gi) ?? []).length > 3) return { ok: false, error: "invalid", spam: true };
  return { ok: true, data: { category, message, contact, version, lang } };
}

/** E-Mail-Adresse? Dann kann direkt geantwortet werden (Reply-To). */
export function contactEmail(contact) {
  return /^[^\s@<>"]{1,64}@[^\s@<>"]{1,180}\.[A-Za-z]{2,24}$/.test(contact) ? contact : null;
}

/** Betreff und Text der E-Mail (reiner Text, kein HTML) */
export function buildEmail({ category, message, contact, version, lang }) {
  const firstLine = message.split("\n")[0].slice(0, 60);
  return {
    subject: `[DARKCORE] ${CATEGORIES[category]}: ${firstLine}${message.length > 60 ? " …" : ""}`,
    text: [
      `Kategorie: ${CATEGORIES[category]}`,
      `Version:   ${version}`,
      `Sprache:   ${lang}`,
      `Kontakt:   ${contact || "– (keine Angabe)"}`,
      "",
      message,
    ].join("\n"),
  };
}

/** Einfache Mengenbegrenzung je Absender (pro Server-Instanz, im Arbeitsspeicher) */
export function createRateLimiter({ perHour = RATE.perHour, windowMs = RATE.windowMs } = {}) {
  const hits = new Map();
  return function allow(ip, now = Date.now()) {
    const key = createHash("sha256").update(`darkcore-feedback:${ip ?? "?"}`).digest("hex").slice(0, 16);
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    // Aufräumen, damit die Liste nicht wächst
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    if (recent.length >= perHour) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}
