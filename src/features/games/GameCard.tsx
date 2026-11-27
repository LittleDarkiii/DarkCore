import { useNavigate } from "react-router-dom";
import { AlertTriangle, CircleAlert, Play, Star } from "lucide-react";
import { useGames } from "../../lib/store/games";
import { useRunningSince } from "../../lib/store/tracker";
import type { Game } from "../../lib/types";
import { GameCover } from "./GameCover";
import { launcherHint } from "./launcherHint";

/** Kachel in der Bibliothek: Klick öffnet das Profil, Hover zeigt Spielen + Favorit. */
export function GameCard({ game }: { game: Game }) {
  const navigate = useNavigate();
  const { launch, toggleFavorite } = useGames();
  const canLaunch = game.exeExists;
  const running = useRunningSince(game.id) != null;
  const hint = launcherHint(game);

  return (
    <article
      className="dc-gamecard"
      tabIndex={0}
      onClick={() => navigate(`/games/${game.id}`)}
      onKeyDown={(e) => e.key === "Enter" && navigate(`/games/${game.id}`)}
    >
      <div className="dc-gamecard__media">
        <GameCover name={game.name} coverPath={game.coverPath} />
        <div className="dc-gamecard__overlay">
          <button
            className="dc-gamecard__play"
            disabled={!canLaunch}
            title={canLaunch ? "Spielen" : "Keine gültige EXE hinterlegt"}
            onClick={(e) => {
              e.stopPropagation();
              void launch(game.id);
            }}
          >
            <Play />
          </button>
        </div>
        <button
          className={game.favorite ? "dc-gamecard__fav is-on" : "dc-gamecard__fav"}
          aria-label={game.favorite ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"}
          title={game.favorite ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"}
          onClick={(e) => {
            e.stopPropagation();
            void toggleFavorite(game.id);
          }}
        >
          <Star />
        </button>
        {running && <span className="dc-runbadge dc-gamecard__running">Läuft</span>}
        {!game.exeExists ? (
          <span className="dc-gamecard__warn" title={game.exePath ? "EXE wurde nicht gefunden" : "Keine EXE hinterlegt"}>
            <AlertTriangle />
          </span>
        ) : (
          hint && (
            <span className="dc-gamecard__warn dc-gamecard__launcher" title={hint.text} aria-label={hint.text}>
              <CircleAlert />
            </span>
          )
        )}
      </div>
      <div className="dc-gamecard__info">
        <h3 title={game.name}>{game.name}</h3>
        <p>{game.categories.length ? game.categories.join(" · ") : "Ohne Kategorie"}</p>
      </div>
    </article>
  );
}
