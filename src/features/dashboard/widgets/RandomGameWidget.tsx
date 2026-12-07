// Widget „Was spiele ich heute?“: zufälliger Vorschlag aus der Bibliothek, neu würfeln, direkt starten.
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dices, Play } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";
import { formatRelative } from "../../../lib/format";
import { useGames } from "../../../lib/store/games";
import type { Game } from "../../../lib/types";
import { GameCover } from "../../games/GameCover";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

/** Kandidaten je nach Einstellung: alle, Favoriten oder seit mindestens 14 Tagen nicht gespielt. */
export function candidates(games: Game[], pool: string, now = Date.now()): Game[] {
  const startable = games.filter((g) => g.exeExists);
  if (pool === "favorites") return startable.filter((g) => g.favorite);
  if (pool === "forgotten") return startable.filter((g) => !g.lastPlayedAt || now - Date.parse(g.lastPlayedAt) > 14 * 86_400_000);
  return startable;
}

export function RandomGameWidget({ options }: WidgetProps) {
  const navigate = useNavigate();
  const { games, launch } = useGames();
  const list = useMemo(() => candidates(games, options.pool ?? "all"), [games, options.pool]);
  const [seed, setSeed] = useState(() => Math.random());
  const pick = list.length ? list[Math.floor(seed * list.length) % list.length] : null;

  if (!pick) {
    return (
      <EmptyState
        compact
        icon={<Dices />}
        title={t("Kein passendes Spiel")}
        text={options.pool === "favorites" ? t("Markiere Spiele mit einem Stern als Favorit.") : t("Füge Spiele in My Games hinzu.")}
      />
    );
  }

  const reroll = () => {
    // nie zweimal hintereinander dasselbe Spiel (wenn es mehr als eins gibt)
    let next = Math.random();
    if (list.length > 1) while (Math.floor(next * list.length) === Math.floor(seed * list.length)) next = Math.random();
    setSeed(next);
  };

  return (
    <div className="dc-randgame">
      <button className="dc-randgame__cover" onClick={() => navigate(`/games/${pick.id}`)} title={t("{name} öffnen", { name: pick.name })}>
        <GameCover name={pick.name} coverPath={pick.coverPath} />
      </button>
      <div className="dc-randgame__info">
        <b>{pick.name}</b>
        <small>{pick.lastPlayedAt ? t("Zuletzt: {lastPlayedAt}", { lastPlayedAt: formatRelative(pick.lastPlayedAt) }) : t("Noch nie über DARKCORE gestartet")}</small>
        <div className="dc-randgame__actions">
          <Button size="sm" icon={<Play />} onClick={() => void launch(pick.id)}>
            {t("Spielen")}</Button>
          <Button size="sm" variant="secondary" icon={<Dices />} onClick={reroll} disabled={list.length < 2}>
            {t("Neu würfeln")}</Button>
        </div>
      </div>
    </div>
  );
}
