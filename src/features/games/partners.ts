// Empfehlungen des Entwicklers (z. B. RadTrack für VALORANT und League of Legends).
// Ohne Bezahlung. Text und Link stehen fest im Code, nachgeladen wird nichts. RadTrack ist ein Ref-Link: Der Anbieter
// zählt damit Besuche und Anmeldungen – das muss in der Oberfläche dabeistehen.
// Sichtbar nur für Spieler, zu denen die Empfehlung passt (passendes Spiel in der Bibliothek).
// Ausblendbar je Empfehlung und ganz abschaltbar (Einstellungen → Empfehlungen).
import { t } from "../../lib/i18n";
import type { Game } from "../../lib/types";

/** Alle Empfehlungen an/aus */
export const PARTNERS_SETTING = "partners.show";
/** Einzeln ausgeblendete Empfehlungen (JSON-Liste von IDs) */
export const PARTNERS_HIDDEN = "partners.hidden";

export interface Partner {
  id: string;
  name: string;
  /** Ein Satz, was der Partner macht */
  text: string;
  /** Kurzer Hinweis für Listen, z. B. „Matches im Detail“ */
  short: string;
  /** Nur zur Anzeige – geöffnet wird im Backend (commands/app.rs, PARTNER_URLS) */
  url: string;
  /** Passt der Partner zu diesem Spiel? */
  fits: (game: Pick<Game, "name" | "source" | "externalId">) => boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const RIOT_PRODUCTS = ["valorant", "league_of_legends"];
const RIOT_NAMES = ["valorant", "leagueoflegends"];

export const PARTNERS: Partner[] = [
  {
    id: "radtrack",
    name: "RadTrack",
    text: t("Deine Matches im Detail: Scoreboards mit Rundenansicht, 2D-Replay und Coaching-Hinweise nach dem Spiel. Grundfunktionen kostenlos, ohne Werbung."),
    short: t("Matches im Detail"),
    url: "radtrack.live/r/darkcore",
    fits: (g) => (g.source === "riot" && RIOT_PRODUCTS.includes(g.externalId ?? "")) || RIOT_NAMES.includes(norm(g.name)),
  },
];

type Values = Record<string, string | undefined>;

export function hiddenPartners(raw: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Partner, die gerade gezeigt werden dürfen (eingeschaltet und nicht ausgeblendet). */
function active(values: Values): Partner[] {
  if (values[PARTNERS_SETTING] === "0") return [];
  const hidden = hiddenPartners(values[PARTNERS_HIDDEN]);
  return PARTNERS.filter((p) => !hidden.includes(p.id));
}

/** Passender Partner für ein Spiel. */
export function partnerFor(game: Pick<Game, "name" | "source" | "externalId">, values: Values): Partner | null {
  return active(values).find((p) => p.fits(game)) ?? null;
}

/** Partner, zu denen etwas in der Bibliothek passt (für Dashboard, Suche, Launcher). */
export function partnersForLibrary(games: Pick<Game, "name" | "source" | "externalId">[], values: Values): Partner[] {
  return active(values).filter((p) => games.some((g) => p.fits(g)));
}
