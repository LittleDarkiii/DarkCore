// Backlog-Ansicht in My Games: vier Spalten (Will ich spielen, Angefangen, Durchgespielt, Abgebrochen).
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ListPlus, ListTodo, Play, Plus, Trophy } from "lucide-react";
import { EmptyState } from "../../components/ui";
import { formatPlaytime } from "../../lib/format";
import { useStats } from "../../lib/hooks/useStats";
import { t, tp } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import type { BacklogStatus, Game } from "../../lib/types";
import { BACKLOG_STATUSES, completionRate, groupBacklog } from "./backlog";
import { BacklogControls } from "./BacklogControls";
import { GameCover } from "./GameCover";
import { coverOf, gameLabel, VARIANT_SOURCE } from "./variants";

export function BacklogBoard({ games }: { games: Game[] }) {
  const groups = useMemo(() => groupBacklog(games), [games]);
  const { stats } = useStats();
  const playtime = useMemo(() => new Map((stats?.perGame ?? []).map((g) => [g.gameId, g.secs])), [stats]);
  const inBacklog = BACKLOG_STATUSES.reduce((n, s) => n + groups[s.id].length, 0);
  const rate = completionRate(groups);

  return (
    <div className="dc-backlog">
      <p className="dc-backlog__summary">
        <Trophy />
        {inBacklog === 0
          ? t("Noch kein Spiel im Backlog. Füge unten Spiele hinzu oder setze den Status im Spielprofil.")
          : tp(inBacklog, "{n} Spiel im Backlog", "{n} Spiele im Backlog") +
            (rate != null ? " · " + t("{rate} % durchgespielt", { rate }) : "")}
      </p>
      <div className="dc-backlog__cols">
        {BACKLOG_STATUSES.map((s) => (
          <Column key={s.id} status={s.id} label={s.label} games={groups[s.id]} all={games} playtime={playtime} />
        ))}
      </div>
    </div>
  );
}

function Column({
  status,
  label,
  games,
  all,
  playtime,
}: {
  status: BacklogStatus;
  label: string;
  games: Game[];
  all: Game[];
  playtime: Map<number, number>;
}) {
  const setBacklog = useGames((s) => s.setBacklog);
  const [adding, setAdding] = useState(false);
  const candidates = all.filter((g) => !g.backlogStatus);

  return (
    <section className={`dc-backlog__col is-${status}`} aria-label={label}>
      <header>
        <h3>{label}</h3>
        <span className="dc-backlog__count">{games.length}</span>
      </header>
      <div className="dc-backlog__list">
        {games.map((g) => (
          <BacklogItem key={g.id} game={g} secs={playtime.get(g.id) ?? 0} />
        ))}
        {games.length === 0 && !adding && (
          <EmptyState compact icon={<ListTodo />} title={t("Leer")} />
        )}
      </div>
      {adding ? (
        <select
          className="dc-input dc-backlog__add"
          autoFocus
          value=""
          onBlur={() => setAdding(false)}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (id) void setBacklog(id, status, null);
            setAdding(false);
          }}
        >
          <option value="">{t("Spiel auswählen …")}</option>
          {candidates.map((g) => (
            <option key={g.id} value={g.id}>
              {gameLabel(g, all)}
            </option>
          ))}
        </select>
      ) : (
        <button className="dc-backlog__addbtn" disabled={candidates.length === 0} onClick={() => setAdding(true)}>
          {candidates.length ? <Plus /> : <ListPlus />}
          {candidates.length ? t("Spiel hinzufügen") : t("Alle Spiele sind im Backlog")}
        </button>
      )}
    </section>
  );
}

function BacklogItem({ game, secs }: { game: Game; secs: number }) {
  const navigate = useNavigate();
  const launch = useGames((s) => s.launch);
  const games = useGames((s) => s.games);
  const label = gameLabel(game, games);
  return (
    <article className="dc-backlog__item">
      <button className="dc-backlog__cover" onClick={() => navigate(`/games/${game.id}`)} title={t("Profil öffnen")}>
        <GameCover name={game.name} coverPath={coverOf(game, games)} />
      </button>
      <div className="dc-backlog__body">
        <div className="dc-backlog__head">
          <button className="dc-backlog__name" onClick={() => navigate(`/games/${game.id}`)} title={label}>
            {label}
          </button>
          {game.exeExists && (
            <button className="dc-iconbtn" title={t("Spielen")} aria-label={t("{name} starten", { name: game.name })} onClick={() => void launch(game.id)}>
              <Play />
            </button>
          )}
        </div>
        <span className="dc-backlog__meta">
          {/* Varianten zählen in der Gesamtstatistik beim übergeordneten Spiel – Zeit steht im Profil */}
          {game.parentId != null ? (VARIANT_SOURCE[game.source] ?? "") : secs > 0 ? formatPlaytime(secs) : t("Noch nicht gespielt")}
        </span>
        <BacklogControls game={game} compact />
      </div>
    </article>
  );
}
