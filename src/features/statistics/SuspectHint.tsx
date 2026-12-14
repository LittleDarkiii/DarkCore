// Hinweis in den Statistiken: Programme, die vermutlich keine Spiele sind (z. B. Wallpaper Engine),
// verfälschen die Spielzeit. DARKCORE schlägt vor, die Erfassung auszuschalten – entscheiden musst du.
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "../../components/ui";
import { formatPlaytime } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { Game, Stats } from "../../lib/types";
import { NOT_SUSPICIOUS_SETTING, parseConfirmed, suspectReason } from "../games/tracking";
import { TrackingOffDialog } from "../games/TrackingSwitch";

export function SuspectHint({ stats }: { stats: Stats }) {
  const games = useGames((s) => s.games);
  const confirmed = parseConfirmed(useSetting(NOT_SUSPICIOUS_SETTING, "[]"));
  const set = useSettings((s) => s.set);
  const [dialog, setDialog] = useState<{ game: Game; secs: number } | null>(null);

  const suspects = games
    .map((g) => {
      const total = stats.perGame.find((p) => p.gameId === g.id);
      return { game: g, total, reason: suspectReason(g, total) };
    })
    // Nur Programme, die schon Zeit gesammelt haben – und die du nicht als Spiel bestätigt hast
    .filter((x) => x.reason && (x.total?.secs ?? 0) > 0 && !confirmed.includes(x.game.id));

  if (!suspects.length) return null;

  return (
    <div className="dc-suspects" role="status">
      <AlertTriangle />
      <div className="dc-suspects__body">
        <b>{t("Diese Einträge sehen nicht nach Spielen aus und verfälschen vielleicht deine Spielzeit:")}</b>
        <ul>
          {suspects.map(({ game, total, reason }) => (
            <li key={game.id}>
              <span>
                <b>{game.name}</b> · {formatPlaytime(total!.secs)}
                {reason === "long" &&
                  " · " + t("Ø {avg} pro Sitzung", { avg: formatPlaytime(Math.round(total!.secs / Math.max(1, total!.sessions))) })}
              </span>
              <span className="dc-row-gap">
                <Button size="sm" onClick={() => setDialog({ game, secs: total!.secs })}>
                  {t("Erfassung ausschalten …")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void set(NOT_SUSPICIOUS_SETTING, JSON.stringify([...confirmed, game.id]))}>
                  {t("Ist ein Spiel")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {dialog && <TrackingOffDialog game={dialog.game} totalSecs={dialog.secs} open onClose={() => setDialog(null)} />}
    </div>
  );
}
