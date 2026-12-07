// Widget „Meistgespielt“: die meistgespielten Spiele dieser Woche, dieses Monats oder insgesamt.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { EmptyState } from "../../../components/ui";
import { api, isTauri } from "../../../lib/api";
import { formatPlaytime } from "../../../lib/format";
import { useGames } from "../../../lib/store/games";
import { useTracker } from "../../../lib/store/tracker";
import { dayKey } from "../../statistics/range";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

/** Erster Tag des Zeitraums (lokal): Montag dieser Woche, 1. des Monats oder sehr früh. */
export function rangeStart(range: string, now = new Date()): string {
  if (range === "all") return "2000-01-01";
  const d = new Date(now.getFullYear(), now.getMonth(), range === "month" ? 1 : now.getDate());
  if (range !== "month") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d);
}

export function TopGamesWidget({ options }: WidgetProps) {
  const games = useGames((s) => s.games);
  const revision = useTracker((s) => s.revision);
  const [rows, setRows] = useState<{ gameId: number; secs: number }[] | null>(null);
  const range = options.range ?? "week";
  const max = Number(options.count) || 5;

  useEffect(() => {
    if (!isTauri()) return setRows([]);
    const today = dayKey(new Date());
    const from = rangeStart(range);
    // „Insgesamt“ braucht einen begrenzten Zeitraum: höchstens 400 Tage pro Abfrage → Statistik nutzen
    const load =
      range === "all"
        ? api.getStats().then((s) => s.perGame.map((g) => ({ gameId: g.gameId, secs: g.secs })))
        : api.statsBreakdown(from, today).then((b) => b.games.map((g) => ({ gameId: g.gameId, secs: g.secs })));
    load.then(setRows).catch(() => setRows([]));
  }, [range, revision]);

  if (!rows) return null;
  if (rows.length === 0) {
    return <EmptyState compact icon={<Trophy />} title={t("Noch keine Spielzeit")} text={t("In diesem Zeitraum wurde nichts gespielt.")} />;
  }
  const top = rows[0]!.secs || 1;
  return (
    <ol className="dc-topgames">
      {rows.slice(0, max).map((r, i) => {
        const g = games.find((x) => x.id === r.gameId);
        return (
          <li key={r.gameId}>
            <span className="dc-topgames__rank">{i + 1}</span>
            <span className="dc-topgames__main">
              {g ? <Link to={`/games/${g.id}`}>{g.name}</Link> : <span>{t("Gelöschtes Spiel")}</span>}
              <span className="dc-topgames__bar">
                <i style={{ width: `${Math.max(3, (r.secs / top) * 100)}%` }} />
              </span>
            </span>
            <b>{formatPlaytime(r.secs)}</b>
          </li>
        );
      })}
    </ol>
  );
}
