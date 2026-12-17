// „Läuft gerade“: zeigt laufende Spiele mit live mitlaufender Sitzungsdauer.
import { Radio } from "lucide-react";
import { formatClock } from "../../lib/format";
import { useNow } from "../../lib/hooks/useNow";
import { useGames } from "../../lib/store/games";
import { useTracker } from "../../lib/store/tracker";
import { GameCover } from "../games/GameCover";
import { coverOf, gameLabel } from "../games/variants";
import { t } from "../../lib/i18n";

export function RunningNow() {
  const running = useTracker((s) => s.status.running);
  const games = useGames((s) => s.games);
  const now = useNow(1000);
  if (!running.length) return null;

  return (
    <div className="dc-running">
      {running.map((r) => {
        const game = games.find((g) => g.id === r.gameId);
        const secs = (now.getTime() - new Date(r.startedAt).getTime()) / 1000;
        return (
          <div key={r.gameId} className="dc-running__item">
            <GameCover name={game?.name ?? "?"} coverPath={coverOf(game, games)} className="dc-running__cover" />
            <div className="dc-running__text">
              <span className="dc-running__label">
                <Radio /> {t("Läuft gerade")}</span>
              <b>{gameLabel(game, games) || t("Spiel")}</b>
            </div>
            <span className="dc-running__clock">{formatClock(secs)}</span>
          </div>
        );
      })}
    </div>
  );
}
