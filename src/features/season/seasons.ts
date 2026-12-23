// Saison-Modi: EIN Verzeichnis für alle Modi – Zeitraum, Farben, Partikel und Name.
// Neuen Modus ergänzen (z. B. Sommer): Eintrag in SEASONS hinzufügen, fertig. Neue Partikel kommen in particles.ts,
// eigene Deko (Symbol, Ecke, Girlande) optional in SeasonDeco.tsx.
// Alles hier ist reine Rechnung in Ortszeit, ohne Speicher und ohne Oberfläche (siehe seasons.test.ts).
import type { ParticleKind } from "./particles";

export type SeasonId = "christmas" | "newyear" | "easter" | "halloween";

export interface SeasonDef {
  id: SeasonId;
  /** Zeitraum, der in diesem Jahr BEGINNT: ab `start` (einschließlich) bis `end` (ausschließlich, 00:00 Uhr) */
  range: (year: number) => { start: Date; end: Date };
  /** Kurzer Höhepunkt innerhalb des Modus (Weihnachts-Special), gleiche Schreibweise wie `range` */
  special?: (year: number) => { start: Date; end: Date };
  /** Farben: die erste ersetzt die Akzentfarbe, alle drei bilden Kartenkanten und Partikel */
  colors: readonly [string, string, string];
  particles: ParticleKind;
  /** Flächen abdunkeln: 1 = unverändert, 0,8 = 20 % dunkler */
  shade?: number;
}

/** Ostersonntag im gregorianischen Kalender (Formel von Meeus/Jones/Butcher, gilt ohne Ausnahmen). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Tage über den Kalender verschieben, nicht über Stunden: An Ostern wird manchmal die Uhr umgestellt. */
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

export const SEASONS: readonly SeasonDef[] = [
  {
    id: "christmas", // 1.12. bis einschließlich 26.12.
    range: (y) => ({ start: new Date(y, 11, 1), end: new Date(y, 11, 27) }),
    // Weihnachts-Special, 24. bis 26.12.: Geschenkbox, Weihnachts-Quiz, festliches Roulette.
    // Der versteckte Erfolg rechnet in Rust mit denselben Tagen (HOLIDAYS in achievements.rs).
    special: (y) => ({ start: new Date(y, 11, 24), end: new Date(y, 11, 27) }),
    colors: ["#F05252", "#2FB872", "#F2C14E"],
    particles: "snow",
  },
  {
    id: "newyear", // 31.12. und 1.1.
    range: (y) => ({ start: new Date(y, 11, 31), end: new Date(y + 1, 0, 2) }),
    colors: ["#E8B53A", "#FFF1C4", "#C98A1B"],
    particles: "fireworks",
  },
  {
    id: "easter", // Karfreitag bis einschließlich Ostermontag
    range: (y) => ({ start: addDays(easterSunday(y), -2), end: addDays(easterSunday(y), 2) }),
    colors: ["#F2A7C3", "#A5DDC0", "#F6E3A1"],
    particles: "petals",
  },
  {
    id: "halloween", // 30.10. bis einschließlich 1.11.
    range: (y) => ({ start: new Date(y, 9, 30), end: new Date(y, 10, 2) }),
    colors: ["#F07A22", "#9A5CF0", "#5B2E99"],
    particles: "fog",
    shade: 0.78,
  },
];

export const seasonById = (id: string | null | undefined): SeasonDef | null => SEASONS.find((s) => s.id === id) ?? null;

/** Welcher Modus gilt zu diesem Zeitpunkt? Prüft auch das Vorjahr, weil Silvester über den Jahreswechsel reicht. */
export function seasonAt(now: Date): SeasonDef | null {
  const year = now.getFullYear();
  return (
    SEASONS.find((s) =>
      [year - 1, year].some((y) => {
        const { start, end } = s.range(y);
        return now >= start && now < end;
      }),
    ) ?? null
  );
}

/** Welches Special läuft gerade? */
export const specialAt = (now: Date): SeasonId | null =>
  SEASONS.find((s) => {
    const range = s.special?.(now.getFullYear());
    return range && now >= range.start && now < range.end;
  })?.id ?? null;

/** Schalter in den Einstellungen (Standard: an) */
export const SEASON_AUTO_SETTING = "season.auto";
/** Vorschau im Prüffeld der Demo: leer = nach Datum, "off" = aus, sonst eine Modus-Kennung,
 *  mit angehängtem "-special" samt Special */
export const SEASON_PREVIEW_SETTING = "season.preview";
export const SPECIAL_SUFFIX = "-special";

/** Was wird angezeigt? Die Vorschau zählt nur in der Demo, in der echten App bleibt sie wirkungslos. */
export function pickSeason(settings: Record<string, string | undefined>, byDate: SeasonId | null, demo: boolean): SeasonDef | null {
  const preview = demo ? settings[SEASON_PREVIEW_SETTING] : undefined;
  if (preview === "off") return null;
  const wanted = seasonById(preview?.replace(SPECIAL_SUFFIX, ""));
  if (wanted) return wanted;
  return settings[SEASON_AUTO_SETTING] === "0" ? null : seasonById(byDate);
}

/** Läuft das Special? Hängt am selben Schalter und an derselben Vorschau wie der Modus. */
export function pickSpecial(settings: Record<string, string | undefined>, byDate: SeasonId | null, demo: boolean): SeasonId | null {
  const preview = demo ? settings[SEASON_PREVIEW_SETTING] : undefined;
  if (preview) return preview.endsWith(SPECIAL_SUFFIX) ? (seasonById(preview.slice(0, -SPECIAL_SUFFIX.length))?.id ?? null) : null;
  return settings[SEASON_AUTO_SETTING] === "0" ? null : byDate;
}

/** Millisekunden bis zur nächsten Prüfung: genau um Mitternacht, sonst spätestens nach einer Minute
 *  (fängt Ruhezustand, Zeitumstellung und eine von Hand verstellte Uhr ab). */
export function nextCheckMs(now: Date): number {
  return Math.max(20, Math.min(60_000, addDays(now, 1).getTime() - now.getTime()));
}
