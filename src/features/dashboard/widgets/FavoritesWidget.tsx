import { useNavigate } from "react-router-dom";
import { Play, Star } from "lucide-react";
import { EmptyState } from "../../../components/ui";
import { useGames } from "../../../lib/store/games";
import { GameCover } from "../../games/GameCover";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

/** Als Favorit markierte Spiele – mit Schnellstart. */
export function FavoritesWidget({ options }: WidgetProps) {
  const navigate = useNavigate();
  const { games, launch } = useGames();
  const favorites = games.filter((g) => g.favorite).slice(0, Number(options.count) || 6);

  if (!favorites.length) {
    return (
      <EmptyState
        icon={<Star />}
        title={t("Keine Favoriten")}
        text={t("Markiere Spiele in My Games mit einem Stern, damit sie hier erscheinen.")}
      />
    );
  }

  return (
    <ul className="dc-favlist">
      {favorites.map((g) => (
        <li key={g.id} onClick={() => navigate(`/games/${g.id}`)}>
          <GameCover name={g.name} coverPath={g.coverPath} className="dc-favlist__cover" />
          <div className="dc-favlist__text">
            <span className="dc-favlist__name">{g.name}</span>
            <span className="dc-favlist__cats">{g.categories.join(" · ") || t("Ohne Kategorie")}</span>
          </div>
          <button
            className="dc-iconbtn"
            title={g.exeExists ? t("Spielen") : t("Keine gültige EXE hinterlegt")}
            disabled={!g.exeExists}
            onClick={(e) => {
              e.stopPropagation();
              void launch(g.id);
            }}
          >
            <Play />
          </button>
        </li>
      ))}
    </ul>
  );
}
