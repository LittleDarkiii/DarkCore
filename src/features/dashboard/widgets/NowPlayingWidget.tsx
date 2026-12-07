// Widget „Läuft gerade“ (Modul Musik): aktueller Spotify-Song und die heutige Hörzeit.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, isTauri } from "../../../lib/api";
import { formatPlaytime } from "../../../lib/format";
import { NowPlayingCard } from "../../music/NowPlaying";
import { musicRange } from "../../music/range";
import { useMusicNow } from "../../music/useMusicNow";
import "../../music/music.css";
import { t } from "../../../lib/i18n";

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
    // kein Link um alles herum – sonst würden die Steuerknöpfe die Seite wechseln
    <div className="dc-nowwidget">
      <NowPlayingCard now={now} compact />
      <span className="dc-nowwidget__foot">
        {today != null && <span className="dc-nowwidget__today">{t("Heute gehört: {today}", { today: formatPlaytime(today) })}</span>}
        <Link to="/music" className="dc-nowwidget__link">
          {t("Zur Musik →")}</Link>
      </span>
    </div>
  );
}
