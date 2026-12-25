// Kleine Bausteine von Game Discovery: Bild, Preis, Datum, Bewertung.
import { useState } from "react";
import { ThumbsUp } from "lucide-react";
import { artUrl } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import type { CatalogEntry, StoreGame } from "../../lib/types";
import { LOCALE, t } from "../../lib/i18n";
import { GameCover } from "../games/GameCover";
import { isUpcoming } from "./filter";

/** Cover: eigenes Bild aus der Bibliothek, sonst das des Shops, sonst das DARKCORE-Platzhaltermotiv. */
export function Cover({ name, entry, urls, className }: { name: string; entry: CatalogEntry | null; urls: (string | null | undefined)[]; className?: string }) {
  const own = useGames((s) => s.games.find((g) => entry?.gameIds.includes(g.id) && g.coverPath)?.coverPath ?? null);
  const [failed, setFailed] = useState<string[]>([]);
  const url = urls.find((u): u is string => Boolean(u) && !failed.includes(u!));
  if (own || !url) return <GameCover name={name} coverPath={own} className={className} />;
  return (
    <div className={["dc-cover", className].filter(Boolean).join(" ")}>
      <img src={artUrl(url)} alt="" loading="lazy" draggable={false} onError={() => setFailed((f) => [...f, url])} />
    </div>
  );
}

export function releaseLabel(g: StoreGame): string {
  // Steht der Tag noch nicht fest, gilt der Text des Shops („2027“, „Demnächst“)
  if (isUpcoming(g) && g.releaseText) return g.releaseText;
  return g.releasedAt ? formatDate(new Date(g.releasedAt * 1000).toISOString()) : g.releaseText || t("Termin unbekannt");
}

export function Price({ game: g }: { game: StoreGame }) {
  if (g.free) return <span className="dc-price">{t("Kostenlos")}</span>;
  if (!g.price) return null;
  return (
    <span className="dc-price">
      {g.price.discount > 0 && <b>−{g.price.discount} %</b>}
      {g.price.discount > 0 && g.price.originalText && <s>{g.price.originalText}</s>}
      {g.price.text}
    </span>
  );
}

export function Reviews({ game: g }: { game: StoreGame }) {
  if (!g.reviews) return null;
  const title = t("{label}: {percent} % von {count} Bewertungen auf Steam sind positiv", { label: g.reviews.label, percent: g.reviews.percent, count: g.reviews.count.toLocaleString(LOCALE) });
  return (
    <span className="dc-reviews" title={title}>
      <ThumbsUp /> {g.reviews.percent} %
    </span>
  );
}

/** Zeitpunkt aus Unix-Sekunden: „heute, 14:05“ wäre zu ungenau für Preise – deshalb immer Datum und Uhrzeit */
export const stamp = (secs: number): string => new Date(secs * 1000).toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
