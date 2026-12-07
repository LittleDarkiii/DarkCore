// Modul Musik: Hörzeit, meistgehörte Songs und Künstler – erfasst aus der Spotify-App, komplett lokal.
import { useEffect, useState } from "react";
import { Disc3, Headphones, Info, ListMusic, Mic2, Pause, Play } from "lucide-react";
import { BarChart } from "../../components/charts";
import { Card, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { useSetting, useSettings } from "../../lib/store/settings";
import { AlbumArt, ArtistImage } from "./MusicArt";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDayLabel, formatHoursShort, formatPlaytime, parseDay } from "../../lib/format";
import type { MusicStats, NowPlaying } from "../../lib/types";
import { clock, musicRange, RANGES, type MusicRange } from "./range";
import { useMusicNow } from "./useMusicNow";
import "./music.css";

export function MusicPage() {
  const [range, setRange] = useState<MusicRange>("week");
  const [stats, setStats] = useState<MusicStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useMusicNow();
  const nowKey = now ? `${now.title}|${now.artist}` : "";
  const artistImagesOn = useSetting("music.artistImages", "1") !== "0";
  const set = useSettings((s) => s.set);
  const [artistImages, setArtistImages] = useState<Record<string, string | null>>({});
  const artistKey = stats?.topArtists.map((a) => a.artist).join("|") ?? "";

  // Künstlerbilder: aus dem Zwischenspeicher, sonst (falls erlaubt) einmalig von Deezer
  useEffect(() => {
    if (!isTauri() || !artistKey) return;
    api
      .musicArtistImages(artistKey.split("|"))
      .then((list) => setArtistImages(Object.fromEntries(list.map((x) => [x.artist, x.image]))))
      .catch(() => undefined);
  }, [artistKey, artistImagesOn]);

  useEffect(() => {
    if (!isTauri()) return;
    const { from, to } = musicRange(range);
    api
      .musicStats(from, to)
      .then((s) => (setStats(s), setError(null)))
      .catch((e) => setError(errorText(e)));
    // neu laden, wenn ein neuer Song beginnt (der vorige ist dann gespeichert)
  }, [range, nowKey]);

  return (
    <>
      <PageHeader
        eyebrow="Modul"
        title="Musik"
        description="Was du in Spotify hörst – Hörzeit, Lieblingssongs und Künstler. Wird nur auf deinem PC erfasst, ohne Spotify-Konto."
      />

      <NowPlayingCard now={now} />

      <div className="dc-segmented dc-music__ranges" role="tablist" aria-label="Zeitraum">
        {RANGES.map((r) => (
          <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? "is-active" : undefined} onClick={() => setRange(r.id)}>
            {r.label}
          </button>
        ))}
      </div>

      {!isTauri() ? (
        <EmptyState icon={<Headphones />} title="Nur in der App verfügbar" />
      ) : error ? (
        <EmptyState icon={<Headphones />} title="Konnte nicht geladen werden" text={error} />
      ) : !stats ? null : stats.plays === 0 ? (
        <EmptyState
          icon={<Headphones />}
          title="Noch nichts gehört"
          text="Starte Musik in der Spotify-App für Windows – ein Song zählt, sobald er 30 Sekunden lief."
        />
      ) : (
        <div className="dc-music">
          <div className="dc-music__tiles">
            <Tile label="Hörzeit" value={formatPlaytime(stats.totalSecs)} />
            <Tile label="Songs gehört" value={String(stats.plays)} />
            <Tile label="Verschiedene Songs" value={String(stats.uniqueTracks)} />
          </div>

          {stats.daily.length > 1 && (
            <Card title="Hörzeit pro Tag" icon={<Disc3 />} className="dc-music__wide">
              <BarChart
                ariaLabel="Hörzeit pro Tag"
                height={170}
                data={stats.daily.map((d, i, arr) => ({
                  label: String(parseDay(d.start).getDate()),
                  title: formatDayLabel(d.start),
                  value: d.secs,
                  current: i === arr.length - 1,
                }))}
                format={formatPlaytime}
                formatAxis={formatHoursShort}
                labelEvery={stats.daily.length > 14 ? 3 : 1}
              />
            </Card>
          )}

          <Card title="Meistgehörte Songs" icon={<ListMusic />}>
            <ol className="dc-music__list">
              {stats.topTracks.map((t, i) => (
                <li key={`${t.title}|${t.artist}`}>
                  <span className="dc-music__rank">{i + 1}</span>
                  <AlbumArt file={t.art} size={42} />
                  <span className="dc-music__main">
                    <b>{t.title}</b>
                    <small>
                      {t.artist}
                      {t.album && ` · ${t.album}`}
                    </small>
                  </span>
                  <span className="dc-music__num">
                    <b>{t.plays}×</b>
                    <small>{formatPlaytime(t.secs)}</small>
                  </span>
                </li>
              ))}
            </ol>
          </Card>

          <Card title="Meistgehörte Künstler" icon={<Mic2 />}>
            <ol className="dc-music__list">
              {stats.topArtists.map((a, i) => (
                <li key={a.artist}>
                  <span className="dc-music__rank">{i + 1}</span>
                  <ArtistImage file={artistImages[a.artist]} size={42} />
                  <span className="dc-music__main">
                    <b>{a.artist}</b>
                    <span className="dc-music__bar">
                      <i style={{ width: `${Math.max(3, (a.secs / (stats.topArtists[0]?.secs || 1)) * 100)}%` }} />
                    </span>
                  </span>
                  <span className="dc-music__num">
                    <b>{formatPlaytime(a.secs)}</b>
                    <small>{a.plays} Songs</small>
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}

      <div className="dc-music__settings">
        <Toggle checked={artistImagesOn} onChange={(v) => void set("music.artistImages", v ? "1" : "0")} label="Künstlerbilder von Deezer laden" />
        <span>Dafür wird nur der Künstlername an Deezer geschickt; jedes Bild wird einmal geladen und lokal gespeichert.</span>
      </div>
      <p className="dc-music__note">
        <Info /> Erfasst wird, was die Spotify-App für Windows abspielt, während DARKCORE läuft (alle 5 Sekunden). Pausen zählen nicht,
        ein Song zählt ab 30 Sekunden. Musik vom Handy oder aus dem Browser wird nicht erfasst. Songs und Album-Cover bleiben auf deinem PC.
      </p>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="dc-tile">
      <span className="dc-tile__label">{label}</span>
      <span className="dc-tile__value">{value}</span>
    </div>
  );
}

export function NowPlayingCard({ now, compact = false }: { now: NowPlaying | null; compact?: boolean }) {
  if (!now) {
    return (
      <div className={compact ? "dc-nowplaying is-idle is-compact" : "dc-nowplaying is-idle"}>
        <span className="dc-nowplaying__icon">
          <Headphones />
        </span>
        <span className="dc-nowplaying__main">
          <b>Gerade läuft nichts</b>
          <small>Starte Musik in der Spotify-App</small>
        </span>
      </div>
    );
  }
  const pct = now.durationSecs && now.positionSecs != null ? Math.min(100, (now.positionSecs / now.durationSecs) * 100) : null;
  return (
    <div className={compact ? "dc-nowplaying is-compact" : "dc-nowplaying"}>
      <span className="dc-nowplaying__cover">
        <AlbumArt file={now.art} size={compact ? 64 : 84} />
        <span className={now.playing ? "dc-nowplaying__state is-playing" : "dc-nowplaying__state"} title={now.playing ? "Läuft" : "Pausiert"}>
          {now.playing ? <Play /> : <Pause />}
        </span>
      </span>
      <span className="dc-nowplaying__main">
        <b title={now.title}>{now.title}</b>
        <small title={`${now.artist}${now.album ? ` · ${now.album}` : ""}`}>
          {now.artist}
          {now.album && !compact && ` · ${now.album}`}
        </small>
        {pct != null && (
          <span className="dc-nowplaying__progress">
            <span>{clock(now.positionSecs)}</span>
            <i>
              <em style={{ width: `${pct}%` }} />
            </i>
            <span>{clock(now.durationSecs)}</span>
          </span>
        )}
      </span>
      {!compact && <span className="dc-nowplaying__badge">{now.playing ? "Läuft gerade" : "Pausiert"}</span>}
    </div>
  );
}
