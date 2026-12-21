// Musik-Wochenrückblick: Hinweis im Musik-Tab und animierte Kartenfolge (wie eine Story).
// Export als Bild (Zusammenfassung), in die Zwischenablage oder als Slideshow (eine PNG je Karte).
// Ein echtes Video kommt später – die Karten sind dafür schon im Story-Format (1080 × 1920) gebaut.
import { AchievementsSlide } from "../../achievements/RecapAchievements";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ChevronRight, ClipboardCopy, Download, Gamepad2, Images, Pause, Play, Sparkles, X } from "lucide-react";
import { Button } from "../../../components/ui";
import { api, coverUrl, isTauri } from "../../../lib/api";
import { errorText, formatPlaytime } from "../../../lib/format";
import { LOCALE, t } from "../../../lib/i18n";
import { useSetting, useSettings } from "../../../lib/store/settings";
import { toast } from "../../../lib/store/toasts";
import type { WeekRecap } from "../../../lib/types";
import { AlbumArt, ArtistImage } from "../MusicArt";
import { bestDay, changeText, fileName, playerShares, RECAP_SEEN_SETTING, shiftWeek, slidesFor, weekRange, type SlideId } from "./recap";
import { renderRecap, type ExportKind } from "./recapCanvas";
import "./recap.css";

const SLIDE_MS = 6000;

/** Hinweis-Karte oben im Musik-Tab: letzte Woche, mit „Neu“, bis du sie angesehen hast. */
export function RecapBanner() {
  const [recap, setRecap] = useState<WeekRecap | null>(null);
  const [open, setOpen] = useState(false);
  const seen = useSetting(RECAP_SEEN_SETTING, "");

  useEffect(() => {
    if (!isTauri()) return;
    api
      .musicRecap()
      .then(setRecap)
      .catch(() => setRecap(null));
  }, []);

  if (!recap || recap.stats.plays === 0) return null;
  const fresh = seen !== recap.from;
  const cover = recap.stats.topTracks[0]?.art;

  return (
    <>
      <button className={fresh ? "dc-recap-banner is-new" : "dc-recap-banner"} onClick={() => setOpen(true)}>
        {cover && <span className="dc-recap-banner__bg" style={{ backgroundImage: `url("${coverUrl(cover)}")` }} aria-hidden />}
        <Sparkles className="dc-recap-banner__icon" />
        <span className="dc-recap-banner__text">
          <b>
            {t("Dein Wochenrückblick")} · {t("KW {week}", { week: recap.week })}
            {fresh && <span className="dc-recap-banner__new">{t("Neu")}</span>}
          </b>
          <small>
            {weekRange(recap.from, recap.to)} · {t("{time} Musik", { time: formatPlaytime(recap.stats.totalSecs) })}
            {recap.stats.topArtists[0] && ` · ${t("Top-Künstler: {artist}", { artist: recap.stats.topArtists[0].artist })}`}
          </small>
        </span>
        <span className="dc-recap-banner__cta">
          <Play /> {t("Ansehen")}
        </span>
      </button>
      {open && <RecapPlayer initial={recap} onClose={() => setOpen(false)} />}
    </>
  );
}

export function RecapPlayer({ initial, onClose }: { initial: WeekRecap; onClose: () => void }) {
  const [recap, setRecap] = useState<WeekRecap>(initial);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [images, setImages] = useState<Record<string, string | null>>({});
  const set = useSettings((s) => s.set);
  const slides = useMemo(() => slidesFor(recap), [recap]);
  const slide = slides[Math.min(index, slides.length - 1)]!;
  const lastWeek = initial.from;
  const canNewer = recap.from < lastWeek;
  const canOlder = recap.firstWeek != null && recap.from > recap.firstWeek;

  // Angesehen → „Neu“ verschwindet
  useEffect(() => {
    if (recap.from === lastWeek) void set(RECAP_SEEN_SETTING, recap.from);
  }, [recap.from, lastWeek, set]);

  // Künstlerbilder (aus dem lokalen Zwischenspeicher bzw. – falls erlaubt – von Deezer)
  useEffect(() => {
    const names = recap.stats.topArtists.map((a) => a.artist);
    if (!names.length || !isTauri()) return;
    api
      .musicArtistImages(names)
      .then((list) => setImages(Object.fromEntries(list.map((x) => [x.artist, x.image]))))
      .catch(() => undefined);
  }, [recap]);

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(slides.length - 1, i))), [slides.length]);

  // Automatisch weiter (Pause mit Leertaste oder Knopf)
  useEffect(() => {
    if (paused || index >= slides.length - 1) return;
    const id = window.setTimeout(() => setIndex((i) => i + 1), SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [index, paused, slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go, onClose]);

  const loadWeek = async (from: string) => {
    try {
      const r = await api.musicRecap(from);
      setRecap(r);
      setIndex(0);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const exportOne = async (kind: ExportKind, how: "file" | "clipboard") => {
    setBusy(how);
    try {
      const blob = await renderRecap(recap, kind, images);
      if (how === "clipboard") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(t("Bild in die Zwischenablage kopiert – z. B. in Discord einfügen"));
      } else {
        const path = await saveDialog({ title: t("Wochenrückblick speichern"), defaultPath: fileName(recap), filters: [{ name: "PNG", extensions: ["png"] }] });
        if (!path) return;
        await api.savePng(path, Array.from(new Uint8Array(await blob.arrayBuffer())));
        toast.success(t("Bild gespeichert"));
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const exportSlideshow = async () => {
    const dir = await openDialog({ title: t("Ordner für die Slideshow wählen"), directory: true, multiple: false });
    if (typeof dir !== "string") return;
    setBusy("slides");
    try {
      const base = dir.replace(/[\\/]+$/, "");
      for (const [i, s] of slides.entries()) {
        const blob = await renderRecap(recap, s, images);
        await api.savePng(`${base}\\${fileName(recap, s, i + 1)}`, Array.from(new Uint8Array(await blob.arrayBuffer())));
      }
      toast.success(t("{n} Bilder gespeichert", { n: slides.length }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const cover = slide === "game" ? recap.game?.coverFile : recap.stats.topTracks[0]?.art;

  return createPortal(
    <div className="dc-recap" role="dialog" aria-modal aria-label={t("Musik-Wochenrückblick")}>
      <div className="dc-recap__top">
        <div className="dc-recap__weeks">
          <button className="dc-iconbtn" disabled={!canOlder} aria-label={t("Woche davor")} onClick={() => void loadWeek(shiftWeek(recap.from, -1))}>
            <ChevronLeft />
          </button>
          <span>
            {t("KW {week}", { week: recap.week })} · {weekRange(recap.from, recap.to)}
          </span>
          <button className="dc-iconbtn" disabled={!canNewer} aria-label={t("Woche danach")} onClick={() => void loadWeek(shiftWeek(recap.from, 1))}>
            <ChevronRight />
          </button>
        </div>
        <button className="dc-iconbtn" aria-label={t("Schließen")} onClick={onClose}>
          <X />
        </button>
      </div>

      <div className="dc-recap__stage">
        <div className="dc-recap__card">
          {cover && <span key={`${recap.from}-${slide}`} className="dc-recap__glow" style={{ backgroundImage: `url("${coverUrl(cover)}")` }} aria-hidden />}
          <div className="dc-recap__bars" aria-hidden>
            {slides.map((s, i) => (
              <span key={s} className={i < index ? "is-done" : i === index ? (paused ? "is-now is-paused" : "is-now") : undefined}>
                <i key={`${recap.from}-${index}`} style={{ animationDuration: `${SLIDE_MS}ms` }} />
              </span>
            ))}
          </div>
          {recap.stats.plays === 0 ? (
            <div className="dc-recap__slide is-intro">
              <h2>{t("In dieser Woche lief keine Musik")}</h2>
            </div>
          ) : (
            <Slide key={`${recap.from}-${slide}`} kind={slide} recap={recap} images={images} />
          )}
          <button className="dc-recap__tap is-prev" aria-label={t("Vorherige Karte")} onClick={() => go(index - 1)} />
          <button className="dc-recap__tap is-next" aria-label={t("Nächste Karte")} onClick={() => go(index + 1)} />
        </div>
      </div>

      <div className="dc-recap__actions">
        <button className="dc-iconbtn" aria-label={paused ? t("Abspielen") : t("Pause")} onClick={() => setPaused((p) => !p)}>
          {paused ? <Play /> : <Pause />}
        </button>
        <Button size="sm" icon={<Download />} disabled={!!busy || recap.stats.plays === 0} onClick={() => void exportOne("summary", "file")}>
          {t("Als Bild speichern")}
        </Button>
        <Button size="sm" variant="secondary" icon={<ClipboardCopy />} disabled={!!busy || recap.stats.plays === 0} onClick={() => void exportOne("summary", "clipboard")}>
          {t("In Zwischenablage")}
        </Button>
        <Button size="sm" variant="secondary" icon={<Images />} disabled={!!busy || recap.stats.plays === 0} onClick={() => void exportSlideshow()}>
          {busy === "slides" ? t("Speichere …") : t("Slideshow speichern")}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

export function Slide({ kind, recap, images }: { kind: SlideId; recap: WeekRecap; images: Record<string, string | null> }) {
  const s = recap.stats;
  if (kind === "intro") {
    const change = changeText(s.totalSecs, recap.prevTotalSecs);
    return (
      <div className="dc-recap__slide is-intro">
        <span className="dc-recap__eyebrow">{t("Dein Wochenrückblick")}</span>
        <h2>{t("Deine Woche in Musik")}</h2>
        <strong className="dc-recap__big">{formatPlaytime(s.totalSecs)}</strong>
        <p>{t("Musik gehört")}</p>
        <p className="dc-recap__muted">
          {t("{plays} Songs · {unique} verschiedene", { plays: s.plays.toLocaleString(LOCALE), unique: s.uniqueTracks.toLocaleString(LOCALE) })}
        </p>
        {change && <p className="dc-recap__muted">{change}</p>}
      </div>
    );
  }
  if (kind === "songs") {
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Top 5")}</span>
        <h2>{t("Deine Songs")}</h2>
        <ol className="dc-recap__list">
          {s.topTracks.slice(0, 5).map((tr, i) => (
            <li key={`${tr.title}-${tr.artist}`} style={{ animationDelay: `${150 + i * 140}ms` }}>
              <span className="dc-recap__rank">{i + 1}</span>
              <AlbumArt file={tr.art} size={58} />
              <span className="dc-recap__txt">
                <b>{tr.title}</b>
                <small>{tr.artist}</small>
              </span>
              <span className="dc-recap__num">{tr.plays}×</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (kind === "artists") {
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Top 5")}</span>
        <h2>{t("Deine Künstler")}</h2>
        <ol className="dc-recap__list">
          {s.topArtists.slice(0, 5).map((a, i) => (
            <li key={a.artist} style={{ animationDelay: `${150 + i * 140}ms` }}>
              <span className="dc-recap__rank">{i + 1}</span>
              <ArtistImage file={images[a.artist]} size={58} />
              <span className="dc-recap__txt">
                <b>{a.artist}</b>
                <small>{t("{plays} Songs", { plays: a.plays })}</small>
              </span>
              <span className="dc-recap__num">{formatPlaytime(a.secs)}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (kind === "achievements") return <AchievementsSlide list={recap.achievements} />;
  if (kind === "game" && recap.game) {
    const g = recap.game;
    return (
      <div className="dc-recap__slide is-game">
        <span className="dc-recap__eyebrow">{t("Spiel der Woche")}</span>
        <h2>{t("Musik beim Zocken")}</h2>
        <span className="dc-recap__gamecover">
          {g.coverFile ? <img src={coverUrl(g.coverFile)} alt="" draggable={false} /> : <Gamepad2 />}
        </span>
        <b className="dc-recap__gamename">{g.name}</b>
        <p className="dc-recap__accent">{t("{time} Musik beim Zocken", { time: formatPlaytime(g.musicSecs) })}</p>
        {g.playSecs > 0 && <p className="dc-recap__muted">{t("{time} gespielt", { time: formatPlaytime(g.playSecs) })}</p>}
      </div>
    );
  }
  const best = bestDay(recap);
  const shares = playerShares(recap);
  return (
    <div className="dc-recap__slide">
      <span className="dc-recap__eyebrow">{t("Fazit")}</span>
      <h2>{t("Deine Woche")}</h2>
      <dl className="dc-recap__facts">
        {best && (
          <div style={{ animationDelay: "150ms" }}>
            <dt>{t("Stärkster Tag")}</dt>
            <dd>
              {best.day} · {formatPlaytime(best.secs)}
            </dd>
          </div>
        )}
        {s.topArtists[0] && (
          <div style={{ animationDelay: "290ms" }}>
            <dt>{t("Künstler der Woche")}</dt>
            <dd>{s.topArtists[0].artist}</dd>
          </div>
        )}
        {s.topAlbums[0] && (
          <div style={{ animationDelay: "430ms" }}>
            <dt>{t("Album der Woche")}</dt>
            <dd>{s.topAlbums[0].album}</dd>
          </div>
        )}
      </dl>
      {shares.length > 0 && (
        <div className="dc-recap__players" style={{ animationDelay: "570ms" }}>
          <span className="dc-recap__eyebrow">{t("Gehört über")}</span>
          {shares.slice(0, 4).map((p) => (
            <div key={p.name} className="dc-recap__share">
              <span style={{ width: `${Math.max(6, p.percent)}%` }} />
              <b>
                {p.name} · {p.percent} %
              </b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
