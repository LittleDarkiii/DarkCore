import { LOCALE, t } from "./i18n";
// Einheitliche Formatierung von Datum und Zeit (deutsch).

const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const relFmt = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

export function formatDate(iso: string | null | undefined): string {
  return iso ? dateFmt.format(new Date(iso)) : "—";
}

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTimeFmt.format(new Date(iso)) : "—";
}

/** „vor 5 Minuten“, „gestern“, „vor 3 Tagen“ … */
export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return t("Noch nie");
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return t("Gerade eben");
  if (abs < 3600) return relFmt.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relFmt.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relFmt.format(Math.round(seconds / 86400), "day");
  return formatDate(iso);
}

// ── Hardware ──

const num = (v: number, digits: number) =>
  v.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 17064120320 → „15,9 GB“ (Basis 1024, wie im Windows Task-Manager) */
export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${num(v, i === 0 ? 0 : digits)} ${units[i]}`;
}

/** Bytes pro Sekunde → „1,2 MB/s“ */
export function formatRate(bps: number | null | undefined): string {
  if (bps == null) return "—";
  return `${formatBytes(bps, bps >= 1024 * 1024 ? 1 : 0)}/s`;
}

/** 3947 → „3,95 GHz“ */
export function formatMhz(mhz: number | null | undefined): string {
  if (mhz == null) return "—";
  return mhz >= 1000 ? `${num(mhz / 1000, 2)} GHz` : `${mhz} MHz`;
}

export function formatPercent(v: number | null | undefined, digits = 0): string {
  return v == null ? "—" : `${num(v, digits)} %`;
}

export function formatTemp(c: number | null | undefined): string {
  return c == null ? "—" : `${Math.round(c)} °C`;
}

/** Sekunden → „10 Std. 27 Min.“ */
export function formatDuration(secs: number | null | undefined): string {
  if (secs == null) return "—";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d) return t("{d} T. {h} Std.", { d, h });
  if (h) return t("{h} Std. {m} Min.", { h, m });
  return t("{m} Min.", { m });
}

// ── Spielzeit ──

/** 45300 → „12 Std. 35 Min.“, 2700 → „45 Min.“, 0 → „0 Min.“ */
export function formatPlaytime(secs: number | null | undefined): string {
  if (secs == null) return "—";
  const totalMin = Math.floor(secs / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return t("{m} Min.", { m });
  const hours = h.toLocaleString(LOCALE);
  return m === 0 ? t("{h} Std.", { h: hours }) : t("{h} Std. {m} Min.", { h: hours, m });
}

/** Kurzform für Diagramm-Achsen: „3 h“, „30 min“ */
export function formatHoursShort(secs: number): string {
  if (secs === 0) return "0";
  if (secs < 3600) return `${Math.round(secs / 60)} min`;
  const h = secs / 3600;
  return `${h.toLocaleString(LOCALE, { maximumFractionDigits: h < 10 ? 1 : 0 })} h`;
}

/** Laufende Sitzung: „1:23:45“ */
export function formatClock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/** "2026-11-20" (lokaler Kalendertag) → Date um 00:00 Uhr lokal */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "2-digit", month: "2-digit" });
const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });
const monthShortFmt = new Intl.DateTimeFormat(LOCALE, { month: "short" });

export const formatDayLabel = (day: string) => dayFmt.format(parseDay(day));
export const formatMonthLabel = (day: string) => monthFmt.format(parseDay(day));
export const formatMonthShort = (day: string) => monthShortFmt.format(parseDay(day));

/** Kalenderwoche nach ISO 8601 (wie in Deutschland üblich) */
export function isoWeek(day: string): number {
  const d = parseDay(day);
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const weekday = date.getUTCDay() || 7; // Montag = 1 … Sonntag = 7
  date.setUTCDate(date.getUTCDate() + 4 - weekday); // Donnerstag derselben Woche
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
}

/** Fehler aus dem Backend als lesbaren Text. */
export function errorText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}
