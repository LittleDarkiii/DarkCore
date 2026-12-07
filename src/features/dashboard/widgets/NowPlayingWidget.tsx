// Widget „Läuft gerade“ (Modul Musik): aktueller Spotify-Song und die heutige Hörzeit.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, isTauri } from "../../../lib/api";
import { formatPlaytime } from "../../../lib/format";
import { NowPlayingCard } from "../../music/MusicPage";
import { musicRange } from "../../music/range";
import { useMusicNow } from "../../music/useMusicNow";
import "../../music/music.css";

export function NowPlayingWidget() {
  const now = useMusicNow();
  const [today, setToday] = useState<number | null>(null);
  const key = now ? `${now.title}|${now.artist}` : "";

  useEffect(() => {
    if (!isTauri()) return;
    const { from, to } = musicRange("today");
    api
      .musicStats(from, to)
      .then((s) => setToday(s.totalSecs))
      .catch(() => undefined);
  }, [key]);

  return (
    <Link to="/music" className="dc-nowwidget" title="Zur Musik-Übersicht">
      <NowPlayingCard now={now} compact />
      {today != null && <span className="dc-nowwidget__today">Heute gehört: {formatPlaytime(today)}</span>}
    </Link>
  );
}
