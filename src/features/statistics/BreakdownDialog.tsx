// Klick auf eine Säule im Spielzeit-Verlauf: welche Spiele an diesem Tag (bzw. in dieser Woche / diesem Monat)
// wie lange gespielt wurden – mit den einzelnen Sitzungen.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Clock, Loader2 } from "lucide-react";
import { EmptyState, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText, formatPlaytime } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import type { Breakdown } from "../../lib/types";
import { GameCover } from "../games/GameCover";
import { timeSpan } from "./range";
import { LOCALE, t, tp } from "../../lib/i18n";

export interface BreakdownRange {
  from: string;
  to: string;
  title: string;
  /** Ein einzelner Tag → Uhrzeiten zeigen, sonst Datum */
  singleDay: boolean;
}

const dateShort = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short" });

export function BreakdownDialog({ range, onClose }: { range: BreakdownRange | null; onClose: () => void }) {
  const games = useGames((s) => s.games);
  const [data, setData] = useState<Breakdown | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!range) return;
    setData(null);
    setError(null);
    api
      .statsBreakdown(range.from, range.to)
      .then(setData)
      .catch((e) => setError(errorText(e)));
  }, [range]);

  const top = data?.games[0]?.secs ?? 1;

  return (
    <Modal open={range !== null} title={range?.title ?? ""} onClose={onClose} width={620}>
      {error ? (
        <EmptyState compact icon={<CalendarDays />} title={t("Konnte nicht geladen werden")} text={error} />
      ) : !data ? (
        <div className="dc-breakdown__loading">
          <Loader2 className="dc-spin" /> {t("Lädt …")}</div>
      ) : data.games.length === 0 ? (
        <EmptyState compact icon={<CalendarDays />} title={t("Nichts gespielt")} text={t("In diesem Zeitraum wurde keine Spielzeit erfasst.")} />
      ) : (
        <>
          <div className="dc-breakdown__sum">
            <Clock />
            <b>{formatPlaytime(data.totalSecs)}</b>
            <span>
              {t("gespielt · {games} · {sessions}", { games: tp(data.games.length, "{n} Spiel", "{n} Spiele"), sessions: tp(data.games.reduce((n, g) => n + g.sessions.length, 0), "{n} Sitzung", "{n} Sitzungen") })}</span>
          </div>
          <ul className="dc-breakdown">
            {data.games.map((g) => {
              const game = games.find((x) => x.id === g.gameId);
              const name = game?.name ?? t("Gelöschtes Spiel");
              const pct = Math.round((g.secs / data.totalSecs) * 100);
              return (
                <li key={g.gameId}>
                  <span className="dc-breakdown__cover">
                    <GameCover name={name} coverPath={game?.coverPath ?? null} />
                  </span>
                  <div className="dc-breakdown__main">
                    <div className="dc-breakdown__head">
                      {game ? (
                        <Link to={`/games/${g.gameId}`} onClick={onClose}>
                          {name}
                        </Link>
                      ) : (
                        <span>{name}</span>
                      )}
                      <b>{formatPlaytime(g.secs)}</b>
                    </div>
                    <span className="dc-breakdown__bar" aria-label={t("{pct} % der Spielzeit", { pct })}>
                      <i style={{ width: `${Math.max(2, (g.secs / top) * 100)}%` }} />
                    </span>
                    <span className="dc-breakdown__sessions">
                      {pct} % ·{" "}
                      {g.sessions
                        .map((s) =>
                          range?.singleDay
                            ? `${timeSpan(s.startedAt, s.durationSecs)} (${formatPlaytime(s.durationSecs)})`
                            : `${dateShort.format(new Date(s.startedAt))} ${formatPlaytime(s.durationSecs)}`,
                        )
                        .join(" · ")}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}
