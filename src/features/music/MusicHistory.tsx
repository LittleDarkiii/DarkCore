// Musik: Verlauf „Zuletzt gehört“ – nach Tagen gruppiert, mit Suche und Weiterblättern.
import { useCallback, useEffect, useRef, useState } from "react";
import { Gamepad2, History, Search, X } from "lucide-react";
import { Button, Card, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDayLabel, formatPlaytime } from "../../lib/format";
import type { RecentPlay } from "../../lib/types";
import { dayKey } from "../statistics/range";
import { groupByDay } from "./insights";
import { AlbumArt } from "./MusicArt";
import { LOCALE, t, tp } from "../../lib/i18n";

const PAGE = 60;
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });

function dayTitle(day: string): string {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (day === dayKey(today)) return t("Heute");
  if (day === dayKey(yesterday)) return t("Gestern");
  return formatDayLabel(day);
}

export function MusicHistory({ reloadKey }: { reloadKey: string }) {
  const [plays, setPlays] = useState<RecentPlay[]>([]);
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async (q: string, before: number | null) => {
    if (!isTauri()) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const page = await api.musicRecent(PAGE, before, q);
      if (id !== seq.current) return; // veraltete Antwort (schneller getippt)
      setPlays((old) => (before === null ? page : [...old, ...page]));
      setMore(page.length === PAGE);
      setError(null);
    } catch (e) {
      if (id === seq.current) setError(errorText(e));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  // Suche leicht verzögert; neuer Song → oben neu laden
  useEffect(() => {
    const item = window.setTimeout(() => void load(query, null), query ? 250 : 0);
    return () => window.clearTimeout(item);
  }, [query, reloadKey, load]);

  const groups = groupByDay(plays);

  return (
    <Card
      title={t("Zuletzt gehört")}
      icon={<History />}
      action={
        <label className="dc-music-search">
          <Search aria-hidden />
          <input className="dc-input" placeholder={t("Song, Künstler oder Album …")} value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button type="button" aria-label={t("Suche leeren")} onClick={() => setQuery("")}>
              <X />
            </button>
          )}
        </label>
      }
    >
      {error ? (
        <p className="dc-muted">{error}</p>
      ) : plays.length === 0 && !loading ? (
        <EmptyState compact icon={<History />} title={query ? t("Keine Treffer") : t("Noch nichts gehört")} />
      ) : (
        <div className="dc-music-history">
          {groups.map((g) => (
            <section key={g.day}>
              <h4>
                {dayTitle(g.day)}
                <small>
                  {tp(g.plays.length, "{n} Song", "{n} Songs")} · {formatPlaytime(g.plays.reduce((s, p) => s + p.listenedSecs, 0))}
                </small>
              </h4>
              <ul>
                {g.plays.map((p) => (
                  <li key={p.id}>
                    <time dateTime={p.startedAt}>{timeFmt.format(new Date(p.startedAt))}</time>
                    <AlbumArt file={p.art} size={38} />
                    <span className="dc-music__main">
                      <b>{p.title}</b>
                      <small>
                        {p.artist}
                        {p.album && ` · ${p.album}`}
                        {p.source && <span className="dc-music-history__src"> · {p.source}</span>}
                      </small>
                    </span>
                    {p.game && (
                      <span className="dc-music-history__game" title={t("Lief beim Spielen von {game}", { game: p.game })}>
                        <Gamepad2 aria-hidden /> {p.game}
                      </span>
                    )}
                    <span className="dc-music-history__len">{formatPlaytime(p.listenedSecs)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {more && (
            <Button variant="secondary" size="sm" disabled={loading} onClick={() => void load(query, plays[plays.length - 1]?.id ?? null)}>
              {loading ? t("Lädt …") : t("Ältere laden")}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
