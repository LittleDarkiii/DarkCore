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

export function GameMusicCard({ game }: { game: Game }) {
  const [stats, setStats] = useState<MusicStats | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    const { from, to } = musicRange("all");
    api.musicStats(from, to, game.id).then(setStats).catch(() => undefined);
  }, [game.id]);

  return (
    <Card title="Musik beim Zocken" icon={<Headphones />}>
      {!stats || stats.plays === 0 ? (
        <p className="dc-muted">Noch keine Musik bei {game.name} erfasst. Läuft Spotify, während du spielst, erscheint sie hier.</p>
      ) : (
        <>
          <p className="dc-music__gamesum">
            <b>{formatPlaytime(stats.totalSecs)}</b> Musik bei {game.name} · {stats.plays} Songs
          </p>
          <ol className="dc-music__list is-small">
            {stats.topTracks.slice(0, 5).map((t, i) => (
              <li key={`${t.title}|${t.artist}`}>
                <span className="dc-music__rank">{i + 1}</span>
                <AlbumArt file={t.art} size={34} />
                <span className="dc-music__main">
                  <b>{t.title}</b>
                  <small>{t.artist}</small>
                </span>
                <span className="dc-music__num">
                  <b>{t.plays}×</b>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
