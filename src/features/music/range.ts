// Musik: Zeiträume (lokale Tage) und kleine Anzeige-Helfer – ohne Oberfläche, testbar.
import { dayKey } from "../statistics/range";
import { t } from "../../lib/i18n";

export type MusicRange = "today" | "week" | "month" | "year" | "all";

export const RANGES: { id: MusicRange; label: string }[] = [
  { id: "today", label: t("Heute") },
  { id: "week", label: t("Diese Woche") },
  { id: "month", label: t("Dieser Monat") },
  { id: "year", label: t("Dieses Jahr") },
  { id: "all", label: t("Insgesamt") },
];

/** Von–bis (einschließlich) für einen Zeitraum. Wochen beginnen am Montag. */
export function musicRange(range: MusicRange, now = new Date()): { from: string; to: string } {
  const to = dayKey(now);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (range === "month") d.setDate(1);
  if (range === "year") d.setMonth(0, 1);
  return { from: range === "all" ? "2000-01-01" : dayKey(d), to };
}

/** „3:07“ aus Sekunden */
export function clock(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return "–";
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
