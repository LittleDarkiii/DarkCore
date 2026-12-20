// Spiele-Wochenrückblick: Hinweis in den Statistiken und animierte Kartenfolge (wie beim Musik-Rückblick).
// Export als Bild (Zusammenfassung), in die Zwischenablage oder als Slideshow (eine PNG je Karte).
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ChevronRight, ClipboardCopy, Download, Gamepad2, Images, Pause, Play, Sparkles, X } from "lucide-react";
import { Button } from "../../../components/ui";
import { api, coverUrl, isTauri } from "../../../lib/api";
import { errorText, formatPlaytime } from "../../../lib/format";
import { t, tp } from "../../../lib/i18n";
import { useGames } from "../../../lib/store/games";
import { useSetting, useSettings } from "../../../lib/store/settings";
import { toast } from "../../../lib/store/toasts";
import type { Game, GameRecap } from "../../../lib/types";
import { AchievementBadge } from "../../achievements/AchievementBadge";
import { coverOf, gameLabel } from "../../games/variants";
import { shiftWeek, weekRange } from "../../music/recap/recap";
import { parseGoals } from "../goals";
import { bestGameDay, GAME_RECAP_SEEN, gameChangeText, gameFileName, gameSlides, weekdayLabels, type GameSlide } from "./recapData";
import { renderGameRecap, type GameExport } from "./gameRecapCanvas";
import "../../music/recap/recap.css";

const SLIDE_MS = 6000;
const nameOf = (id: number, games: Game[]) => games.find((g) => g.id === id)?.name ?? t("Entferntes Spiel");

/** Karte oben in den Statistiken: letzte Woche, mit „Neu“, bis du sie angesehen hast. */
export function GameRecapBanner() {
  const [recap, setRecap] = useState<GameRecap | null>(null);
  const [open, setOpen] = useState(false);
  const seen = useSetting(GAME_RECAP_SEEN, "");
  const games = useGames((s) => s.games);

  useEffect(() => {
    if (!isTauri()) return;
    api
      .gamesRecap()
      .then(setRecap)
      .catch(() => setRecap(null));
  }, []);

  if (!recap || recap.totalSecs === 0) return null;
  const fresh = seen !== recap.from;
  const top = recap.topGames[0];
  const cover = top ? coverOf(games.find((g) => g.id === top.gameId), games) : null;

  return (
    <>
      <button className={fresh ? "dc-recap-banner is-new" : "dc-recap-banner"} onClick={() => setOpen(true)}>
        {cover && <span className="dc-recap-banner__bg" style={{ backgroundImage: `url("${coverUrl(cover)}")` }} aria-hidden />}
        <Sparkles className="dc-recap-banner__icon" />
        <span className="dc-recap-banner__text">
          <b>
            {t("Dein Spiele-Wochenrückblick")} · {t("KW {week}", { week: recap.week })}
            {fresh && <span className="dc-recap-banner__new">{t("Neu")}</span>}
          </b>
          <small>
            {weekRange(recap.from, recap.to)} · {t("{time} gespielt", { time: formatPlaytime(recap.totalSecs) })}
            {top && ` · ${t("Spiel der Woche: {name}", { name: nameOf(top.gameId, games) })}`}
          </small>
        </span>
        <span className="dc-recap-banner__cta">
          <Play /> {t("Ansehen")}
        </span>
      </button>
      {open && <GameRecapPlayer initial={recap} onClose={() => setOpen(false)} />}
    </>
  );
}

export function GameRecapPlayer({ initial, onClose }: { initial: GameRecap; onClose: () => void }) {
  const [recap, setRecap] = useState<GameRecap>(initial);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const games = useGames((s) => s.games);
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  const goal = parseGoals(values);
  const weeklyGoal = goal.kind === "target" ? goal.weekly : 0;
  const slides = useMemo(() => gameSlides(recap, weeklyGoal), [recap, weeklyGoal]);
  const slide = slides[Math.min(index, slides.length - 1)]!;
  const canNewer = recap.from < initial.from;
  const canOlder = recap.firstWeek != null && recap.from > recap.firstWeek;

  useEffect(() => {
    if (recap.from === initial.from) void set(GAME_RECAP_SEEN, recap.from);
  }, [recap.from, initial.from, set]);

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(slides.length - 1, i))), [slides.length]);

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
      setRecap(await api.gamesRecap(from));
      setIndex(0);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const render = (kind: GameExport) => renderGameRecap(recap, kind, games, weeklyGoal);
  const bytes = async (blob: Blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));

  const exportOne = async (how: "file" | "clipboard") => {
    setBusy(how);
    try {
      const blob = await render("summary");
      if (how === "clipboard") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(t("Bild in die Zwischenablage kopiert – z. B. in Discord einfügen"));
      } else {
        const path = await saveDialog({ title: t("Wochenrückblick speichern"), defaultPath: gameFileName(recap), filters: [{ name: "PNG", extensions: ["png"] }] });
        if (!path) return;
        await api.savePng(path, await bytes(blob));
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
        await api.savePng(`${base}\\${gameFileName(recap, s, i + 1)}`, await bytes(await render(s)));
      }
      toast.success(t("{n} Bilder gespeichert", { n: slides.length }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const topCover = recap.topGames[0] ? coverOf(games.find((g) => g.id === recap.topGames[0]!.gameId), games) : null;
  const empty = recap.totalSecs === 0;

  return createPortal(
    <div className="dc-recap" role="dialog" aria-modal aria-label={t("Spiele-Wochenrückblick")}>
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
          {topCover && <span key={`${recap.from}-${slide}`} className="dc-recap__glow" style={{ backgroundImage: `url("${coverUrl(topCover)}")` }} aria-hidden />}
          <div className="dc-recap__bars" aria-hidden>
            {slides.map((s, i) => (
              <span key={s} className={i < index ? "is-done" : i === index ? (paused ? "is-now is-paused" : "is-now") : undefined}>
                <i key={`${recap.from}-${index}`} style={{ animationDuration: `${SLIDE_MS}ms` }} />
              </span>
            ))}
          </div>
          {empty ? (
            <div className="dc-recap__slide is-intro">
              <h2>{t("In dieser Woche wurde nicht gespielt")}</h2>
            </div>
          ) : (
            <Slide key={`${recap.from}-${slide}`} kind={slide} recap={recap} games={games} weeklyGoal={weeklyGoal} onClose={onClose} />
          )}
          <button className="dc-recap__tap is-prev" aria-label={t("Vorherige Karte")} onClick={() => go(index - 1)} />
          <button className="dc-recap__tap is-next" aria-label={t("Nächste Karte")} onClick={() => go(index + 1)} />
        </div>
      </div>

      <div className="dc-recap__actions">
        <button className="dc-iconbtn" aria-label={paused ? t("Abspielen") : t("Pause")} onClick={() => setPaused((p) => !p)}>
          {paused ? <Play /> : <Pause />}
        </button>
        <Button size="sm" icon={<Download />} disabled={!!busy || empty} onClick={() => void exportOne("file")}>
          {t("Als Bild speichern")}
        </Button>
        <Button size="sm" variant="secondary" icon={<ClipboardCopy />} disabled={!!busy || empty} onClick={() => void exportOne("clipboard")}>
          {t("In Zwischenablage")}
        </Button>
        <Button size="sm" variant="secondary" icon={<Images />} disabled={!!busy || empty} onClick={() => void exportSlideshow()}>
          {busy === "slides" ? t("Speichere …") : t("Slideshow speichern")}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

function Cover({ game, games, size }: { game: Game | undefined; games: Game[]; size: "sm" | "lg" }) {
  const cover = coverOf(game, games);
  return (
    <span className={`dc-grecap__cover is-${size}`}>
      {cover ? <img src={coverUrl(cover)} alt="" draggable={false} /> : <Gamepad2 />}
    </span>
  );
}

function Slide({
  kind,
  recap,
  games,
  weeklyGoal,
  onClose,
}: {
  kind: GameSlide;
  recap: GameRecap;
  games: Game[];
  weeklyGoal: number;
  onClose: () => void;
}) {
  const byId = (id: number) => games.find((g) => g.id === id);
  const variant = (id: number | undefined) => (id == null ? null : (byId(id)?.name ?? null));

  if (kind === "intro") {
    const change = gameChangeText(recap.totalSecs, recap.prevTotalSecs);
    return (
      <div className="dc-recap__slide is-intro">
        <span className="dc-recap__eyebrow">{t("Dein Wochenrückblick")}</span>
        <h2>{t("Deine Woche im Spiel")}</h2>
        <strong className="dc-recap__big">{formatPlaytime(recap.totalSecs)}</strong>
        <p>{t("gespielt")}</p>
        <p className="dc-recap__muted">{t("{sessions} Sitzungen an {days} Tagen", { sessions: recap.sessions, days: recap.daysPlayed })}</p>
        {change && <p className="dc-recap__muted">{change}</p>}
      </div>
    );
  }
  if (kind === "top") {
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Top 5")}</span>
        <h2>{t("Deine Spiele")}</h2>
        <ol className="dc-recap__list">
          {recap.topGames.slice(0, 5).map((g, i) => {
            const v = variant(g.topVariant?.[0]);
            return (
              <li key={g.gameId} style={{ animationDelay: `${150 + i * 140}ms` }}>
                <span className="dc-recap__rank">{i + 1}</span>
                <Cover game={byId(g.gameId)} games={games} size="sm" />
                <span className="dc-recap__txt">
                  <b>{nameOf(g.gameId, games)}</b>
                  <small>{v ? t("meist {variant}", { variant: v }) : tp(g.sessions, "{n} Sitzung", "{n} Sitzungen")}</small>
                </span>
                <span className="dc-recap__num">{formatPlaytime(g.secs)}</span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }
  if (kind === "highlights") {
    const best = bestGameDay(recap);
    const max = Math.max(...recap.daily, 1);
    const labels = weekdayLabels(recap);
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Highlights")}</span>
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
          {recap.longest && (
            <div style={{ animationDelay: "290ms" }}>
              <dt>{t("Längste Sitzung")}</dt>
              <dd>
                {formatPlaytime(recap.longest.secs)} · {nameOf(recap.longest.gameId, games)}
              </dd>
            </div>
          )}
        </dl>
        <div className="dc-grecap__days" style={{ animationDelay: "430ms" }}>
          {recap.daily.map((s, i) => (
            <span key={i} title={formatPlaytime(s)}>
              <i className={s > 0 ? "is-on" : undefined} style={{ height: `${Math.max(4, (s / max) * 100)}%`, animationDelay: `${500 + i * 70}ms` }} />
              <small>{labels[i]}</small>
            </span>
          ))}
        </div>
      </div>
    );
  }
  if (kind === "goals") {
    const pct = weeklyGoal > 0 ? Math.min(100, Math.round((recap.totalSecs / weeklyGoal) * 100)) : 0;
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Ziele & Backlog")}</span>
        <h2>{t("Dein Fortschritt")}</h2>
        {weeklyGoal > 0 && (
          <div className="dc-grecap__goal" style={{ animationDelay: "150ms" }}>
            <span>{t("Wochenziel")}</span>
            <b>
              {formatPlaytime(recap.totalSecs)} / {formatPlaytime(weeklyGoal)}
            </b>
            <span className="dc-recap__share">
              <span style={{ width: `${Math.max(6, pct)}%`, background: recap.totalSecs >= weeklyGoal ? "var(--dc-success)" : undefined }} />
              <b>{recap.totalSecs >= weeklyGoal ? t("Erreicht ✓") : `${pct} %`}</b>
            </span>
          </div>
        )}
        {recap.completed.length > 0 && (
          <dl className="dc-recap__facts" style={{ marginTop: 20 }}>
            <div style={{ animationDelay: "350ms" }}>
              <dt>{t("Durchgespielt")}</dt>
              {recap.completed.slice(0, 5).map((id) => (
                <dd key={id}>✓ {gameLabel(byId(id), games) || t("Spiel")}</dd>
              ))}
            </div>
          </dl>
        )}
      </div>
    );
  }
  if (kind === "achievements") {
    const shown = recap.achievements.slice(0, 6);
    const more = recap.achievements.length - shown.length;
    return (
      <div className="dc-recap__slide">
        <span className="dc-recap__eyebrow">{t("Erfolge der Woche")}</span>
        <h2>{tp(recap.achievements.length, "{n} Erfolg freigeschaltet", "{n} Erfolge freigeschaltet")}</h2>
        <ul className="dc-recap__list dc-grecap__ach">
          {shown.map((a, i) => (
            <li key={a.id} style={{ animationDelay: `${150 + i * 140}ms` }}>
              <AchievementBadge category={a.category} tier={a.tier} size={52} />
              <b>{a.name}</b>
            </li>
          ))}
        </ul>
        {more > 0 && <p className="dc-recap__muted">{t("und {n} weitere", { n: more })}</p>}
      </div>
    );
  }
  const top = recap.topGames[0];
  if (!top) {
    return (
      <div className="dc-recap__slide is-intro">
        <h2>{t("Bis nächste Woche!")}</h2>
      </div>
    );
  }
  const v = variant(top.topVariant?.[0]);
  return (
    <div className="dc-recap__slide is-game">
      <span className="dc-recap__eyebrow">{t("Spiel der Woche")}</span>
      <h2>{nameOf(top.gameId, games)}</h2>
      <Cover game={byId(top.gameId)} games={games} size="lg" />
      <p className="dc-recap__accent">{formatPlaytime(top.secs)}</p>
      {v && <p className="dc-recap__muted">{t("meist {variant}", { variant: v })}</p>}
      <Link to={`/games/${top.gameId}`} className="dc-recap__muted" onClick={onClose}>
        {t("Zum Spielprofil")}
      </Link>
    </div>
  );
}
