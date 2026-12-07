// Spielprofil → „Musik beim Zocken“ (Modul Musik): was du bei diesem Spiel am meisten gehört hast.
import { useEffect, useState } from "react";
import { Headphones } from "lucide-react";
import { Card } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { formatPlaytime } from "../../lib/format";
import type { Game, MusicStats } from "../../lib/types";
import { AlbumArt } from "./MusicArt";
import { musicRange } from "./range";
import "./music.css";
import { t, tj } from "../../lib/i18n";

export function GameMusicCard({ game }: { game: Game }) {
  const [stats, setStats] = useState<MusicStats | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    const { from, to } = musicRange("all");
    api.musicStats(from, to, game.id).then(setStats).catch(() => undefined);
  }, [game.id]);

  return (
    <Card title={t("Musik beim Zocken")} icon={<Headphones />}>
      {!stats || stats.plays === 0 ? (
        <p className="dc-muted">{t("Noch keine Musik bei {name} erfasst. Läuft Spotify, während du spielst, erscheint sie hier.", { name: game.name })}</p>
      ) : (
        <>
          <p className="dc-music__gamesum">
            {tj("<b>{totalSecs}</b> Musik bei {name} · {plays} Songs", { totalSecs: formatPlaytime(stats.totalSecs), name: game.name, plays: stats.plays })}</p>
          <ol className="dc-music__list is-small">
            {stats.topTracks.slice(0, 5).map((item, i) => (
              <li key={`${item.title}|${item.artist}`}>
                <span className="dc-music__rank">{i + 1}</span>
                <AlbumArt file={item.art} size={34} />
                <span className="dc-music__main">
                  <b>{item.title}</b>
                  <small>{item.artist}</small>
                </span>
                <span className="dc-music__num">
                  <b>{item.plays}×</b>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
