// Modul Musik: Läuft gerade (mit Steuerung), Highlights, Hörzeit, Lieblingszeiten, Top-Songs/-Künstler/-Alben
// und der Verlauf – erfasst aus der Spotify-App, komplett lokal.
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Clock3, Crown, Disc3, Flame, Headphones, History, Info, ListMusic, Mic2, TrendingDown, TrendingUp } from "lucide-react";
import { BarChart } from "../../components/charts";
import { Card, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDayLabel, formatHoursShort, formatPlaytime, parseDay } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { MusicStats, MusicStreak } from "../../lib/types";
import { change, previousRange } from "./insights";
import { AlbumArt, ArtistImage } from "./MusicArt";
import { MusicHeatmap } from "./MusicHeatmap";
import { MusicHistory } from "./MusicHistory";
import { NowPlayingHero, useCoverColor } from "./NowPlaying";
import { musicRange, RANGES, type MusicRange } from "./range";
import { useMusicNow } from "./useMusicNow";
import "./music.css";

// Bisheriger Import-Pfad für das Dashboard-Widget
export { NowPlayingCard } from "./NowPlaying";

type View = "stats" | "history";

export function MusicPage() {
  const [view, setView] = useState<View>("stats");
  const [range, setRange] = useState<MusicRange>("week");
  const [stats, setStats] = useState<MusicStats | null>(null);
  const [prev, setPrev] = useState<MusicStats | null>(null);
  const [streak, setStreak] = useState<MusicStreak | null>(null);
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

  // neu laden, wenn ein neuer Song beginnt (der vorige ist dann gespeichert)
  useEffect(() => {
    if (!isTauri()) return;
    const { from, to } = musicRange(range);
    const before = previousRange(range);
    api
      .musicStats(from, to)
      .then((s) => (setStats(s), setError(null)))
      .catch((e) => setError(errorText(e)));
    if (before) {
      api
        .musicStats(before.from, before.to)
        .then(setPrev)
        .catch(() => setPrev(null));
    } else setPrev(null);
    api
      .musicStreak()
      .then(setStreak)
      .catch(() => undefined);
  }, [range, nowKey]);

  const before = previousRange(range);

  return (
    <>
      <PageHeader
        eyebrow="Modul"
        title="Musik"
        description="Was du in Spotify hörst – Hörzeit, Lieblingssongs, Künstler und Alben. Wird nur auf deinem PC erfasst, ohne Spotify-Konto."
      />

      <NowPlayingHero now={now} />

      <div className="dc-music__bar-top">
        <div className="dc-segmented dc-music__views" role="tablist" aria-label="Ansicht">
          <button role="tab" aria-selected={view === "stats"} className={view === "stats" ? "is-active" : undefined} onClick={() => setView("stats")}>
            <BarChart3 aria-hidden /> Statistik
          </button>
          <button role="tab" aria-selected={view === "history"} className={view === "history" ? "is-active" : undefined} onClick={() => setView("history")}>
            <History aria-hidden /> Verlauf
          </button>
        </div>
        {view === "stats" && (
          <div className="dc-segmented dc-music__ranges" role="tablist" aria-label="Zeitraum">
            {RANGES.map((r) => (
              <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? "is-active" : undefined} onClick={() => setRange(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!isTauri() ? (
        <EmptyState icon={<Headphones />} title="Nur in der App verfügbar" />
      ) : view === "history" ? (
        <MusicHistory reloadKey={nowKey} />
      ) : error ? (
        <EmptyState icon={<Headphones />} title="Konnte nicht geladen werden" text={error} />
      ) : !stats ? null : stats.plays === 0 ? (
        <EmptyState
          icon={<Headphones />}
          title="In diesem Zeitraum noch nichts gehört"
          text="Starte Musik in der Spotify-App für Windows – ein Song zählt, sobald er 30 Sekunden lief."
        />
      ) : (
        <div className="dc-music">
          <div className="dc-music__tiles">
            <Tile label="Hörzeit" value={formatPlaytime(stats.totalSecs)} delta={prev ? change(stats.totalSecs, prev.totalSecs) : null} vs={before?.label} />
            <Tile label="Songs gehört" value={String(stats.plays)} delta={prev ? change(stats.plays, prev.plays) : null} vs={before?.label} />
            <Tile label="Verschiedene Songs" value={String(stats.uniqueTracks)} hint={`${stats.plays ? (stats.plays / stats.uniqueTracks).toLocaleString("de-DE", { maximumFractionDigits: 1 }) : 0}× je Song im Schnitt`} />
            <Tile
              label="Hör-Serie"
              icon={<Flame />}
              value={streak ? `${streak.current} ${streak.current === 1 ? "Tag" : "Tage"}` : "–"}
              hint={streak ? `Rekord: ${streak.longest} ${streak.longest === 1 ? "Tag" : "Tage"} am Stück` : undefined}
            />
          </div>

          <div className="dc-music__highlights">
            {stats.topTracks[0] && <TopSongHighlight track={stats.topTracks[0]} />}
            {stats.topArtists[0] && (
              <div className="dc-music-hl is-artist">
                <ArtistImage file={artistImages[stats.topArtists[0].artist]} size={112} />
                <span className="dc-music-hl__main">
                  <span className="dc-music-hl__eyebrow">
                    <Crown aria-hidden /> Künstler des Zeitraums
                  </span>
                  <b>{stats.topArtists[0].artist}</b>
                  <small>
                    {formatPlaytime(stats.topArtists[0].secs)} · {stats.topArtists[0].plays} Songs ·{" "}
                    {Math.round((stats.topArtists[0].secs / Math.max(1, stats.totalSecs)) * 100)} % deiner Hörzeit
                  </small>
                </span>
              </div>
            )}
          </div>

          {stats.daily.length > 1 && (
            <Card title="Hörzeit pro Tag" icon={<Disc3 />}>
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
          <Card title="Wann du hörst" icon={<Clock3 />} className={stats.daily.length > 1 ? undefined : "dc-music__wide"}>
            <MusicHeatmap hours={stats.hours} />
          </Card>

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
            <ol className="dc-artists">
              {stats.topArtists.map((a, i) => (
                <li key={a.artist} title={`${a.artist}: ${formatPlaytime(a.secs)}, ${a.plays} Songs`}>
                  <span className="dc-artists__img">
                    <ArtistImage file={artistImages[a.artist]} size={i === 0 ? 92 : 72} />
                    <span className="dc-artists__rank">{i + 1}</span>
                  </span>
                  <b>{a.artist}</b>
                  <small>{formatPlaytime(a.secs)}</small>
                </li>
              ))}
            </ol>
          </Card>

          {stats.topAlbums.length > 0 && (
            <Card title="Meistgehörte Alben" icon={<Disc3 />} className="dc-music__wide">
              <ol className="dc-albums">
                {stats.topAlbums.map((a, i) => (
                  <li key={`${a.album}|${a.artist}`}>
                    <span className="dc-albums__cover">
                      <AlbumArt file={a.art} size={132} />
                      <span className="dc-artists__rank">{i + 1}</span>
                    </span>
                    <b title={a.album}>{a.album}</b>
                    <small title={a.artist}>{a.artist}</small>
                    <small>
                      {formatPlaytime(a.secs)} · {a.plays} Songs
                    </small>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      )}

      <div className="dc-music__settings">
        <Toggle checked={artistImagesOn} onChange={(v) => void set("music.artistImages", v ? "1" : "0")} label="Künstlerbilder von Deezer laden" />
        <span>Dafür wird nur der Künstlername an Deezer geschickt; jedes Bild wird einmal geladen und lokal gespeichert.</span>
      </div>
      <p className="dc-music__note">
        <Info /> Erfasst wird, was die Spotify-App für Windows abspielt, während DARKCORE läuft (alle 5 Sekunden). Pausen zählen nicht,
        ein Song zählt ab 30 Sekunden. Musik vom Handy oder aus dem Browser wird nicht erfasst. Songs und Album-Cover bleiben auf deinem PC.
        Die Steuerknöpfe schicken nur Zurück, Abspielen/Pause und Weiter an die Spotify-App.
      </p>
    </>
  );
}

function TopSongHighlight({ track }: { track: MusicStats["topTracks"][number] }) {
  const color = useCoverColor(track.art);
  return (
    <div className="dc-music-hl is-song" style={color ? { ["--np" as string]: color } : undefined}>
      <AlbumArt file={track.art} size={112} />
      <span className="dc-music-hl__main">
        <span className="dc-music-hl__eyebrow">
          <Crown aria-hidden /> Song des Zeitraums
        </span>
        <b title={track.title}>{track.title}</b>
        <small>{track.artist}</small>
        <small>
          {track.plays}× gehört · {formatPlaytime(track.secs)}
        </small>
      </span>
    </div>
  );
}

function Tile({ label, value, delta, vs, hint, icon }: { label: string; value: string; delta?: number | null; vs?: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="dc-tile dc-music-tile">
      <span className="dc-tile__label">
        {icon}
        {label}
      </span>
      <span className="dc-tile__value">{value}</span>
      {delta != null ? (
        <span className={`dc-music-tile__delta ${delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}`}>
          {delta > 0 ? <TrendingUp aria-hidden /> : delta < 0 ? <TrendingDown aria-hidden /> : null}
          {delta > 0 ? "+" : ""}
          {delta} % zu {vs}
        </span>
      ) : hint ? (
        <span className="dc-music-tile__hint">{hint}</span>
      ) : vs ? (
        <span className="dc-music-tile__hint">{`kein Vergleich zu ${vs}`}</span>
      ) : null}
    </div>
  );
}
