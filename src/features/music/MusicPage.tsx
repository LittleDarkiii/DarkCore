// Modul Musik: Läuft gerade (mit Steuerung), Highlights, Hörzeit, Lieblingszeiten, Top-Songs/-Künstler/-Alben
// und der Verlauf – erfasst aus der Spotify-App, komplett lokal.
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Clock3, Crown, Disc3, Flame, Headphones, History, Info, ListMusic, Mic2, TrendingDown, TrendingUp } from "lucide-react";
import { BarChart } from "../../components/charts";
import { Card, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatHoursShort, formatPlaytime } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { MusicStats, MusicStreak } from "../../lib/types";
import { change, listenBars, previousRange } from "./insights";
import { AlbumArt, ArtistImage } from "./MusicArt";
import { MusicHeatmap } from "./MusicHeatmap";
import { MusicHistory } from "./MusicHistory";
import { NowPlayingHero, useCoverColor } from "./NowPlaying";
import { musicRange, RANGES, type MusicRange } from "./range";
import { useMusicNow } from "./useMusicNow";
import "./music.css";
import { RecapBanner } from "./recap/WeeklyRecap";
import { LOCALE, t, tj, tp } from "../../lib/i18n";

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
  const bars = stats ? listenBars(range, stats) : null;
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
        eyebrow={t("Modul")}
        title={t("Musik")}
        description={t("Was du in Spotify, YouTube Music & Co. hörst – Hörzeit, Lieblingssongs, Künstler und Alben. Wird nur auf deinem PC erfasst, ohne Konto.")}
      />

      <RecapBanner />
      <NowPlayingHero now={now} />

      <div className="dc-music__bar-top">
        <div className="dc-segmented dc-music__views" role="tablist" aria-label={t("Ansicht")}>
          <button role="tab" aria-selected={view === "stats"} className={view === "stats" ? "is-active" : undefined} onClick={() => setView("stats")}>
            <BarChart3 aria-hidden /> {t("Statistik")}</button>
          <button role="tab" aria-selected={view === "history"} className={view === "history" ? "is-active" : undefined} onClick={() => setView("history")}>
            <History aria-hidden /> {t("Verlauf")}</button>
        </div>
        {view === "stats" && (
          <div className="dc-segmented dc-music__ranges" role="tablist" aria-label={t("Zeitraum")}>
            {RANGES.map((r) => (
              <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? "is-active" : undefined} onClick={() => setRange(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!isTauri() ? (
        <EmptyState icon={<Headphones />} title={t("Nur in der App verfügbar")} />
      ) : view === "history" ? (
        <MusicHistory reloadKey={nowKey} />
      ) : error ? (
        <EmptyState icon={<Headphones />} title={t("Konnte nicht geladen werden")} text={error} />
      ) : !stats ? null : stats.plays === 0 ? (
        <EmptyState
          icon={<Headphones />}
          title={t("In diesem Zeitraum noch nichts gehört")}
          text={t("Starte Musik in Spotify, YouTube Music oder einem anderen Player – ein Song zählt, sobald er 30 Sekunden lief.")}
        />
      ) : (
        <div className="dc-music">
          <div className="dc-music__tiles">
            <Tile label={t("Hörzeit")} value={formatPlaytime(stats.totalSecs)} delta={prev ? change(stats.totalSecs, prev.totalSecs) : null} vs={before?.label} />
            <Tile label={t("Songs gehört")} value={String(stats.plays)} delta={prev ? change(stats.plays, prev.plays) : null} vs={before?.label} />
            <Tile label={t("Verschiedene Songs")} value={String(stats.uniqueTracks)} hint={t("{value}× je Song im Schnitt", { value: stats.plays ? (stats.plays / stats.uniqueTracks).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) : 0 })} />
            <Tile
              label={t("Hör-Serie")}
              icon={<Flame />}
              value={streak ? tp(streak.current, "{n} Tag", "{n} Tage") : "–"}
              hint={streak ? tp(streak.longest, "Rekord: {n} Tag am Stück", "Rekord: {n} Tage am Stück") : undefined}
            />
          </div>

          <div className="dc-music__highlights">
            {stats.topTracks[0] && <TopSongHighlight track={stats.topTracks[0]} />}
            {stats.topArtists[0] && (
              <div className="dc-music-hl is-artist">
                <ArtistImage file={artistImages[stats.topArtists[0].artist]} size={112} />
                <span className="dc-music-hl__main">
                  <span className="dc-music-hl__eyebrow">
                    <Crown aria-hidden /> {t("Künstler des Zeitraums")}</span>
                  <b>{stats.topArtists[0].artist}</b>
                  <small>
                    {t("{secs} · {plays} Songs · {value} % deiner Hörzeit", { secs: formatPlaytime(stats.topArtists[0].secs), plays: stats.topArtists[0].plays, value: Math.round((stats.topArtists[0].secs / Math.max(1, stats.totalSecs)) * 100) })}</small>
                </span>
              </div>
            )}
          </div>

          <Card title={bars!.title} icon={<Disc3 />}>
            <BarChart
              ariaLabel={bars!.title}
              height={170}
              data={bars!.data}
              format={formatPlaytime}
              formatAxis={formatHoursShort}
              labelEvery={bars!.labelEvery}
            />
          </Card>
          <Card title={t("Wann du hörst")} icon={<Clock3 />}>
            <MusicHeatmap hours={stats.hours} />
          </Card>

          <Card title={t("Meistgehörte Songs")} icon={<ListMusic />}>
            <ol className="dc-music__list">
              {stats.topTracks.map((item, i) => (
                <li key={`${item.title}|${item.artist}`}>
                  <span className="dc-music__rank">{i + 1}</span>
                  <AlbumArt file={item.art} size={42} />
                  <span className="dc-music__main">
                    <b>{item.title}</b>
                    <small>
                      {item.artist}
                      {item.album && ` · ${item.album}`}
                    </small>
                  </span>
                  <span className="dc-music__num">
                    <b>{item.plays}×</b>
                    <small>{formatPlaytime(item.secs)}</small>
                  </span>
                </li>
              ))}
            </ol>
          </Card>

          <Card title={t("Meistgehörte Künstler")} icon={<Mic2 />}>
            <ol className="dc-artists">
              {stats.topArtists.map((a, i) => (
                <li key={a.artist} title={t("{artist}: {secs}, {plays} Songs", { artist: a.artist, secs: formatPlaytime(a.secs), plays: a.plays })}>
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
            <Card title={t("Meistgehörte Alben")} icon={<Disc3 />} className="dc-music__wide">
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
                      {t("{secs} · {plays} Songs", { secs: formatPlaytime(a.secs), plays: a.plays })}</small>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      )}

      <PlayerSourceSetting />
      <div className="dc-music__settings">
        <Toggle checked={artistImagesOn} onChange={(v) => void set("music.artistImages", v ? "1" : "0")} label={t("Künstlerbilder von Deezer laden")} />
        <span>{t("Dafür wird nur der Künstlername an Deezer geschickt; jedes Bild wird einmal geladen und lokal gespeichert.")}</span>
      </div>
      <p className="dc-music__note">
        <Info /> {t("Erfasst wird, was Player an die Windows-Medienanzeige melden, während DARKCORE läuft (alle 5 Sekunden). Pausen zählen nicht, ein Song zählt ab 30 Sekunden. Musik vom Handy wird nicht erfasst. Songs und Album-Cover bleiben auf deinem PC. Die Steuerknöpfe schicken nur Zurück, Abspielen/Pause und Weiter an den Player, der gerade erfasst wird.")}</p>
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
          <Crown aria-hidden /> {t("Song des Zeitraums")}</span>
        <b title={track.title}>{track.title}</b>
        <small>{track.artist}</small>
        <small>
          {t("{plays}× gehört · {secs}", { plays: track.plays, secs: formatPlaytime(track.secs) })}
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
          {tj("{value}{value2}{delta} % zu {vs}", { value: delta > 0 ? <TrendingUp aria-hidden /> : delta < 0 ? <TrendingDown aria-hidden /> : null, value2: delta > 0 ? "+" : "", delta, vs })}
        </span>
      ) : hint ? (
        <span className="dc-music-tile__hint">{hint}</span>
      ) : vs ? (
        <span className="dc-music-tile__hint">{t("kein Vergleich zu {vs}", { vs })}</span>
      ) : null}
    </div>
  );
}

/** Welche Player erfasst werden (siehe Backend modules/music/players.rs). */
function PlayerSourceSetting() {
  const value = useSetting("music.sources", "music");
  const set = useSettings((s) => s.set);
  const options: [string, string][] = [
    ["spotify", t("Nur Spotify")],
    ["music", t("Musik-Apps")],
    ["all", t("Alles")],
  ];
  const hint: Record<string, string> = {
    spotify: t("Nur die Spotify-App – wie bis Version 1.11."),
    music: t("Spotify und alle anderen Musik-Apps (z. B. YouTube Music, Apple Music, Deezer, TIDAL, Spotifast). Aus dem Browser zählt Musik mit Album (YouTube Music, Spotify Web) – normale YouTube-Videos nicht."),
    all: t("Alles, was Titel und Interpret meldet – auch Videos im Browser und Videoplayer."),
  };
  const current = options.some(([v]) => v === value) ? value : "music";
  return (
    <div className="dc-music__settings dc-music__sources">
      <span className="dc-music__sources-label">{t("Erfasste Player")}</span>
      <div className="dc-segmented" role="radiogroup" aria-label={t("Erfasste Player")}>
        {options.map(([v, label]) => (
          <button key={v} role="radio" aria-checked={current === v} className={current === v ? "is-active" : undefined} onClick={() => void set("music.sources", v)}>
            {label}
          </button>
        ))}
      </div>
      <span>{hint[current]}</span>
    </div>
  );
}
