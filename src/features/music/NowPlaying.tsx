// Musik: „Läuft gerade“ – großes Feld auf der Musik-Seite und kompakt im Dashboard-Widget.
// Mit Steuerung (Zurück / Play-Pause / Weiter), flüssig weiterlaufender Position und Akzentfarbe aus dem Cover.
import { useEffect, useState } from "react";
import { Headphones, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { api, coverUrl } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { NowPlaying } from "../../lib/types";
import { accentFromPixels, livePosition } from "./insights";
import { AlbumArt } from "./MusicArt";
import { clock } from "./range";
import { refreshMusicNow } from "./useMusicNow";
import { t, tj } from "../../lib/i18n";

const colorCache = new Map<string, string | null>();

/** Akzentfarbe eines Album-Covers (wird je Bild einmal berechnet). */
export function useCoverColor(file: string | null | undefined): string | null {
  const [color, setColor] = useState<string | null>(file ? (colorCache.get(file) ?? null) : null);
  useEffect(() => {
    if (!file) return setColor(null);
    if (colorCache.has(file)) return setColor(colorCache.get(file) ?? null);
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      let c: string | null = null;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 24;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, 24, 24);
          c = accentFromPixels(ctx.getImageData(0, 0, 24, 24).data);
        }
      } catch {
        c = null; // Bild nicht lesbar – dann eben ohne Farbe
      }
      colorCache.set(file, c);
      if (alive) setColor(c);
    };
    img.onerror = () => {
      colorCache.set(file, null);
      if (alive) setColor(null);
    };
    // eigener Cache-Eintrag mit Freigabe-Header (ältere zwischengespeicherte Antworten hatten keinen)
    const url = coverUrl(file);
    img.src = url.startsWith("http") ? `${url}?c=1` : url;
    return () => {
      alive = false;
    };
  }, [file]);
  return color;
}

/** Position, die beim Abspielen jede Sekunde weiterläuft. */
function useLivePosition(now: NowPlaying | null): number | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!now?.playing) return;
    const item = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(item);
  }, [now?.playing, now?.sampledAt]);
  return now ? livePosition(now) : null;
}

function Controls({ now, size }: { now: NowPlaying; size: "lg" | "sm" }) {
  // Sofort umschalten, bis die nächste Messung den echten Zustand liefert
  const [pending, setPending] = useState<boolean | null>(null);
  useEffect(() => setPending(null), [now.playing, now.title, now.sampledAt]);
  const playing = pending ?? now.playing;

  const send = async (action: "prev" | "toggle" | "next") => {
    if (action === "toggle") setPending(!playing);
    try {
      await api.musicControl(action);
      window.setTimeout(refreshMusicNow, 900);
      window.setTimeout(refreshMusicNow, 2000);
    } catch (e) {
      setPending(null);
      toast.error(errorText(e));
    }
  };

  return (
    <span className={`dc-np-controls is-${size}`} role="group" aria-label={t("Wiedergabe steuern")}>
      <button type="button" title={t("Zurück")} aria-label={t("Zurück")} onClick={() => void send("prev")}>
        <SkipBack />
      </button>
      <button type="button" className="is-main" title={playing ? t("Pause") : t("Abspielen")} aria-label={playing ? t("Pause") : t("Abspielen")} onClick={() => void send("toggle")}>
        {playing ? <Pause /> : <Play />}
      </button>
      <button type="button" title={t("Weiter")} aria-label={t("Weiter")} onClick={() => void send("next")}>
        <SkipForward />
      </button>
    </span>
  );
}

function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span className={`dc-eq${playing ? " is-playing" : ""}`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

function Progress({ now }: { now: NowPlaying }) {
  const pos = useLivePosition(now);
  if (pos == null || !now.durationSecs) return null;
  const pct = Math.min(100, (pos / now.durationSecs) * 100);
  return (
    <span className="dc-nowplaying__progress">
      <span>{clock(pos)}</span>
      <i>
        <em style={{ width: `${pct}%` }} />
      </i>
      <span>{clock(now.durationSecs)}</span>
    </span>
  );
}

/** Großes Feld oben auf der Musik-Seite. */
export function NowPlayingHero({ now }: { now: NowPlaying | null }) {
  const color = useCoverColor(now?.art);
  if (!now) {
    return (
      <div className="dc-np-hero is-idle">
        <span className="dc-np-hero__idleicon">
          <Headphones />
        </span>
        <span className="dc-np-hero__main">
          <span className="dc-np-hero__eyebrow">{t("Läuft gerade")}</span>
          <b className="dc-np-hero__title">{t("Gerade läuft nichts")}</b>
          <small>{t("Starte Musik in Spotify, YouTube Music oder einem anderen Player – hier erscheint sie dann mit Cover und Steuerung.")}</small>
        </span>
      </div>
    );
  }
  return (
    <div className={`dc-np-hero${now.playing ? " is-playing" : ""}`} style={color ? { ["--np" as string]: color } : undefined}>
      {now.art && <span className="dc-np-hero__bg" style={{ backgroundImage: `url("${coverUrl(now.art)}")` }} aria-hidden />}
      <span className="dc-np-hero__cover">
        <AlbumArt file={now.art} size={148} />
      </span>
      <span className="dc-np-hero__main">
        <span className="dc-np-hero__eyebrow">
          <Equalizer playing={now.playing} />
          {now.playing ? t("Läuft gerade") : t("Pausiert")}
          {now.player && <span className="dc-np-hero__player">· {t("über {player}", { player: now.player })}</span>}
        </span>
        <b className="dc-np-hero__title" title={now.title}>
          {now.title}
        </b>
        <small title={`${now.artist}${now.album ? ` · ${now.album}` : ""}`}>
          {now.artist}
          {now.album && ` · ${now.album}`}
        </small>
        <Progress now={now} />
        <Controls now={now} size="lg" />
      </span>
    </div>
  );
}

/** Kompakt (Dashboard-Widget). */
export function NowPlayingCard({ now, compact = false }: { now: NowPlaying | null; compact?: boolean }) {
  const color = useCoverColor(now?.art);
  if (!now) {
    return (
      <div className={compact ? "dc-nowplaying is-idle is-compact" : "dc-nowplaying is-idle"}>
        <span className="dc-nowplaying__icon">
          <Headphones />
        </span>
        <span className="dc-nowplaying__main">
          {tj("<b>Gerade läuft nichts</b><small>Starte Musik in deinem Player</small>")}
        </span>
      </div>
    );
  }
  return (
    <div className={compact ? "dc-nowplaying is-compact" : "dc-nowplaying"} style={color ? { ["--np" as string]: color } : undefined}>
      <span className="dc-nowplaying__cover">
        <AlbumArt file={now.art} size={compact ? 64 : 84} />
      </span>
      <span className="dc-nowplaying__main">
        <b title={now.title}>
          <Equalizer playing={now.playing} /> {now.title}
        </b>
        <small title={`${now.artist}${now.album ? ` · ${now.album}` : ""}`}>
          {now.artist}
          {now.album && !compact && ` · ${now.album}`}
        </small>
        <Progress now={now} />
      </span>
      <Controls now={now} size="sm" />
    </div>
  );
}
