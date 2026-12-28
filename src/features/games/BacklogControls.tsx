// Status und Fortschritt eines Spiels im Backlog – im Spielprofil und in der Backlog-Ansicht.
import { useEffect, useState } from "react";
import { Gem } from "lucide-react";
import { t } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import type { BacklogStatus, Game } from "../../lib/types";
import { BACKLOG_STATUSES, clampProgress } from "./backlog";

export function BacklogControls({ game, compact }: { game: Game; compact?: boolean }) {
  const setBacklog = useGames((s) => s.setBacklog);
  const setPerfect = useGames((s) => s.setPerfect);
  const [progress, setProgress] = useState(game.progress ?? 0);
  useEffect(() => setProgress(game.progress ?? 0), [game.progress]);

  const saveProgress = () => {
    const p = clampProgress(progress);
    if (game.backlogStatus && p !== (game.progress ?? 0)) void setBacklog(game.id, game.backlogStatus, p);
  };

  return (
    <div className={compact ? "dc-backlogctl is-compact" : "dc-backlogctl"}>
      {compact ? (
        <select
          className="dc-input dc-backlogctl__select"
          value={game.backlogStatus ?? ""}
          aria-label={t("Backlog-Status")}
          onChange={(e) => void setBacklog(game.id, (e.target.value || null) as BacklogStatus | null, game.progress)}
        >
          {BACKLOG_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
          <option value="">{t("Aus dem Backlog nehmen")}</option>
        </select>
      ) : (
        <div className="dc-segmented dc-backlogctl__seg" role="radiogroup" aria-label={t("Backlog-Status")}>
          {BACKLOG_STATUSES.map((s) => (
            <button
              key={s.id}
              role="radio"
              aria-checked={game.backlogStatus === s.id}
              className={game.backlogStatus === s.id ? "is-active" : undefined}
              onClick={() => void setBacklog(game.id, game.backlogStatus === s.id ? null : s.id, game.progress)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {game.backlogStatus && (
        <label className="dc-backlogctl__progress">
          <span>{t("Fortschritt")}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            onPointerUp={saveProgress}
            onKeyUp={saveProgress}
            onBlur={saveProgress}
            aria-valuetext={`${progress} %`}
          />
          <b>{progress} %</b>
        </label>
      )}
      {!compact && game.backlogStatus === "completed" && (
        <button type="button" className={game.perfect ? "dc-perfect is-on" : "dc-perfect"} aria-pressed={game.perfect} onClick={() => void setPerfect(game.id, !game.perfect)}>
          <Gem />
          {game.perfect ? t("100 % geschafft") : t("Als 100 % geschafft markieren")}
        </button>
      )}
    </div>
  );
}
