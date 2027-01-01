// Mini-Modus: kleines Fenster immer im Vordergrund (Uhr, Spielzeit, Musik, Timer, Aktionen, Systemwerte).
// Läuft als eigenes Fenster („mini“) mit derselben Oberfläche, aber ohne Seitenleiste und Seiten.
// Was angezeigt wird und wie es aussieht, stellst du in den Einstellungen → „Mini-Modus“ ein.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { Award, Check, Loader2, Lock, Maximize2, Pause, Play, SkipBack, SkipForward, Timer, X } from "lucide-react";
import { Logo } from "../../components/layout/Logo";
import { api, isTauri } from "../../lib/api";
import { applyFont, DEFAULT_FONT, FONT_SETTING } from "../../lib/fonts";
import { formatBytes, formatClock, formatPercent, formatPlaytime, formatRate, formatTemp } from "../../lib/format";
import { useNow } from "../../lib/hooks/useNow";
import { LOCALE, t, tp } from "../../lib/i18n";
import { isModuleEnabled } from "../../lib/modules";
import { useCommand } from "../../lib/store/command";
import { useGames } from "../../lib/store/games";
import { useMonitor } from "../../lib/store/monitor";
import { useSetting, useSettings } from "../../lib/store/settings";
import { useTimers } from "../../lib/store/timers";
import { useTracker } from "../../lib/store/tracker";
import { applyTheme } from "../../lib/theme";
import { useGradient } from "../../lib/hooks/useGradient";
import type { Snapshot, Stats } from "../../lib/types";
import { AlbumArt } from "../music/MusicArt";
import { refreshMusicNow, useMusicNow } from "../music/useMusicNow";
import { goalProgress, parseGoals } from "../statistics/goals";
import { gameLabel } from "../games/variants";
import { SeasonBadge } from "../season/SeasonDeco";
import { SeasonLayer } from "../season/SeasonLayer";
import { useSeason, useSeasonClockRunner } from "../season/useSeason";
import {
  MAX_MINI_ACTIONS,
  MAX_MINI_GAMES,
  MINI_ITEMS_SETTING,
  MINI_KEYS,
  MINI_WIDTH_PX,
  needsMonitor,
  parseIdList,
  parseMiniItems,
  parseMiniLook,
  parseMiniShowcase,
  type MiniItemId,
} from "./items";
import { ShowcaseBlock } from "./ShowcaseBlock";
import "../music/music.css";
import "./mini.css";

const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dateFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short" });
const QUICK_TIMERS = [15, 30, 60];

export function MiniApp() {
  const loaded = useSettings((s) => s.loaded);
  const values = useSettings((s) => s.values);
  const accent = useSetting("ui.accent", "#E04444");
  const gradient = useGradient();
  const theme = useSetting("ui.theme", "darkcore");
  const font = useSetting(FONT_SETTING, DEFAULT_FONT);
  const items = parseMiniItems(values[MINI_ITEMS_SETTING]);
  const look = parseMiniLook(values);
  const width = MINI_WIDTH_PX[look.width];
  const root = useRef<HTMLDivElement>(null);
  useSeasonClockRunner();
  const season = useSeason();

  useEffect(() => {
    // Durchsichtiger Fensterhintergrund – die Deckkraft bestimmt .dc-mini selbst
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    void useSettings.getState().load();
    void useTracker.getState().init();
    void useGames.getState().load();
  }, []);

  useEffect(() => {
    applyTheme({ accent, theme, motion: false, gradient, season });
  }, [accent, theme, gradient, season]);
  useEffect(() => {
    void applyFont(font, isTauri() ? api.readCustomFont : undefined);
  }, [font]);

  // Fenstergröße an Inhalt und gewählte Breite anpassen
  useEffect(() => {
    const el = root.current;
    if (!el || !isTauri()) return;
    let last = "";
    const fit = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      const key = `${width}x${h}`;
      if (h > 0 && key !== last) {
        last = key;
        void getCurrentWindow().setSize(new LogicalSize(width, h));
      }
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, [loaded, width]);

  if (!loaded) return null;

  // Ganzes Fenster ziehbar („deep“ = auch Text, Logo und Werte darin; Knöpfe sind automatisch ausgenommen).
  // Ein einfaches data-tauri-drag-region gilt nur für das Element selbst – dann „klebte“ das Fenster,
  // sobald man z. B. die Uhr oder das Logo erwischte.
  const drag = look.locked ? {} : { "data-tauri-drag-region": "deep" };
  const style = { "--dc-mini-alpha": `${look.opacity}%`, width } as CSSProperties;

  return (
    <div className={`dc-mini is-${look.size}${look.locked ? " is-locked" : ""}`} style={style} ref={root} {...drag}>
      <SeasonLayer mini />
      {look.header ? (
        <header className="dc-mini__bar">
          <span className="dc-mini__brand">
            <Logo size={14} />
            DARK<b>CORE</b>
            <SeasonBadge size={13} />
            {look.locked && <Lock className="dc-mini__lock" aria-label={t("Position gesperrt")} />}
          </span>
          <button title={t("DARKCORE öffnen")} aria-label={t("DARKCORE öffnen")} onClick={() => void api.showMainWindow()}>
            <Maximize2 />
          </button>
          <button title={t("Mini-Modus schließen")} aria-label={t("Mini-Modus schließen")} onClick={() => void api.miniClose()}>
            <X />
          </button>
        </header>
      ) : (
        !look.locked && <div className="dc-mini__grip" title={t("Zum Verschieben ziehen")} />
      )}
      {items.length === 0 ? (
        <p className="dc-mini__empty">{t("Keine Werte gewählt – in den Einstellungen unter „Mini-Modus“ auswählen.")}</p>
      ) : needsMonitor(items) ? (
        <MonitorItems items={items} />
      ) : (
        <Items items={items} />
      )}
      <MiniAchievement />
    </div>
  );
}

/** Neuer Erfolg während eines Spiels: leuchtet kurz auf, ohne Ton und ohne die Fenstergröße zu ändern. */
function MiniAchievement() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    const stop = listen<string[]>("achievements://changed", (e) => {
      const on = useSettings.getState().values["notify.achievements"] !== "0";
      if (on && useTracker.getState().status.running.length > 0) setNames(e.payload);
    });
    // Prüffeld der Demo: auch ohne laufendes Spiel
    const stopPreview = listen<string[]>("achievements://preview", (e) => setNames(e.payload));
    return () => {
      void stop.then((off) => off());
      void stopPreview.then((off) => off());
    };
  }, []);
  useEffect(() => {
    if (!names.length) return;
    const id = window.setTimeout(() => setNames([]), 6000);
    return () => window.clearTimeout(id);
  }, [names]);
  if (!names.length) return null;
  return (
    <div className="dc-mini__achievement" role="status">
      <Award />
      <span>{names.length === 1 ? names[0] : t("{n} neue Erfolge", { n: names.length })}</span>
    </div>
  );
}

/** Mit Hardware-Werten: misst nur, solange diese Komponente sichtbar ist. */
function MonitorItems({ items }: { items: MiniItemId[] }) {
  const { latest, error } = useMonitor();
  return <Items items={items} snapshot={latest} error={error} />;
}

/** Statistik für „heute“ und „Ziele“: jede Minute und bei jedem Spielstart/-ende neu laden. */
function useMiniStats(enabled: boolean): Stats | null {
  const revision = useTracker((s) => s.revision);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let alive = true;
    api
      .getStats()
      .then((s) => alive && setStats(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled, revision, tick]);
  return stats;
}

function Items({ items, snapshot, error }: { items: MiniItemId[]; snapshot?: Snapshot | null; error?: string | null }) {
  const now = useNow(1000);
  const running = useTracker((s) => s.status.running);
  const games = useGames((s) => s.games);
  const values = useSettings((s) => s.values);
  const stats = useMiniStats(items.includes("today") || items.includes("goals"));
  const s = snapshot;
  const dash = error ? "!" : "…";

  const row = (id: MiniItemId): ReactNode => {
    switch (id) {
      case "clock":
        return (
          <div key={id} className="dc-mini__clock">
            <span className="dc-mini__time">{timeFormat.format(now)}</span>
            <span className="dc-mini__date">{dateFormat.format(now)}</span>
          </div>
        );
      case "session": {
        const first = running[0];
        if (!first) return <Row key={id} label={t("Sitzung")} value={t("Kein Spiel aktiv")} muted />;
        const name = gameLabel(games.find((g) => g.id === first.gameId), games) || t("Spiel");
        const secs = (now.getTime() - new Date(first.startedAt).getTime()) / 1000;
        return <Row key={id} label={name} value={formatClock(secs)} strong />;
      }
      case "today":
        return <Row key={id} label={t("Heute gespielt")} value={stats ? formatPlaytime(stats.todaySecs) : "…"} />;
      case "goals":
        return <GoalsBlock key={id} stats={stats} values={values} />;
      case "showcase":
        return <ShowcaseBlock key={id} mode={parseMiniShowcase(values[MINI_KEYS.showcase])} />;
      case "music":
        return isModuleEnabled(values, "music") ? <MusicBlock key={id} /> : <Row key={id} label={t("Musik")} value={t("Modul aus")} muted />;
      case "timer":
        return <TimerBlock key={id} now={now} />;
      case "launch":
        return <LaunchBlock key={id} raw={values[MINI_KEYS.launchGames]} />;
      case "command":
        return isModuleEnabled(values, "command") ? (
          <CommandBlock key={id} raw={values[MINI_KEYS.commandActions]} />
        ) : (
          <Row key={id} label="COMMAND" value={t("Modul aus")} muted />
        );
      case "cpu":
        return <Row key={id} label="CPU" value={s ? formatPercent(s.cpu.usage) : dash} percent={s?.cpu.usage} />;
      case "cpuTemp":
        return <Row key={id} label={t("CPU-Temp.")} value={s ? formatTemp(s.cpu.temperature) : dash} />;
      case "gpu":
        return <Row key={id} label="GPU" value={s ? formatPercent(s.gpu?.usage) : dash} percent={s?.gpu?.usage} />;
      case "gpuTemp":
        return <Row key={id} label={t("GPU-Temp.")} value={s ? formatTemp(s.gpu?.temperature) : dash} />;
      case "ram": {
        const pct = s?.memory.total ? (s.memory.used / s.memory.total) * 100 : null;
        return <Row key={id} label="RAM" value={s ? `${formatBytes(s.memory.used)} · ${formatPercent(pct)}` : dash} percent={pct} />;
      }
      case "vram": {
        const used = s?.gpu?.vramUsed;
        const total = s?.gpu?.vramTotal;
        const pct = used != null && total ? (used / total) * 100 : null;
        return <Row key={id} label="VRAM" value={s ? formatBytes(used) : dash} percent={pct} />;
      }
      case "net":
        return <Row key={id} label={t("Netzwerk")} value={s ? `↓ ${formatRate(s.network.rxBps)}  ↑ ${formatRate(s.network.txBps)}` : dash} />;
      case "disks": {
        if (!s) return <Row key={id} label={t("Datenträger")} value={dash} />;
        const disks = s.disks.filter((d) => !d.removable && d.total > 0);
        return (
          <div key={id} className="dc-mini__group">
            {disks.map((d) => (
              <Row
                key={d.mount}
                label={d.mount.replace(/\\$/, "")}
                value={t("{free} frei", { free: formatBytes(d.available) })}
                percent={((d.total - d.available) / d.total) * 100}
              />
            ))}
          </div>
        );
      }
    }
  };

  return <div className="dc-mini__items">{items.map(row)}</div>;
}

function Row({ label, value, percent, muted, strong }: { label: string; value: string; percent?: number | null; muted?: boolean; strong?: boolean }) {
  return (
    <div className={`dc-mini__row${muted ? " is-muted" : ""}${strong ? " is-strong" : ""}`}>
      <span className="dc-mini__label" title={label}>
        {label}
      </span>
      <span className="dc-mini__value">{value}</span>
      {percent != null && (
        <span className="dc-mini__meter" aria-hidden>
          <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
        </span>
      )}
    </div>
  );
}

// ── Bausteine ───────────────────────────────────────────────

function GoalsBlock({ stats, values }: { stats: Stats | null; values: Record<string, string> }) {
  if (!stats) return <Row label={t("Ziele & Serien")} value="…" muted />;
  const goals = parseGoals(values);
  const { weekly, daily } = goalProgress(stats, goals);
  const limit = goals.kind === "limit";
  const bars = [
    weekly ? { label: limit ? t("Wochengrenze") : t("Wochenziel"), p: weekly } : null,
    daily ? { label: limit ? t("Tagesgrenze") : t("Tagesziel"), p: daily } : null,
  ].filter((b) => b != null);
  return (
    <div className="dc-mini__group">
      <Row label={t("Serie")} value={tp(stats.currentStreak, "{n} Tag", "{n} Tage")} />
      {bars.length === 0 && <Row label={t("Ziel")} value={t("Kein Ziel gesetzt")} muted />}
      {bars.map(({ label, p }) => (
        <div key={label} className={`dc-mini__row${limit && !p.met ? " is-over" : !limit && p.met ? " is-met" : ""}`}>
          <span className="dc-mini__label">{label}</span>
          <span className="dc-mini__value">
            {formatPlaytime(p.secs)} / {formatPlaytime(p.goal)}
          </span>
          <span className="dc-mini__meter" aria-hidden>
            <span style={{ width: `${Math.min(100, p.percent)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function MusicBlock() {
  const now = useMusicNow();
  const control = (action: "prev" | "toggle" | "next") =>
    void api
      .musicControl(action)
      .then(() => window.setTimeout(refreshMusicNow, 400))
      .catch(() => undefined);
  if (!now) return <Row label={t("Musik")} value={t("Nichts läuft")} muted />;
  const pct = now.positionSecs != null && now.durationSecs ? (now.positionSecs / now.durationSecs) * 100 : null;
  return (
    <div className="dc-mini__music">
      <AlbumArt file={now.art} size={36} />
      <div className="dc-mini__musictext">
        <span className="dc-mini__song" title={now.title}>
          {now.title}
        </span>
        <span className="dc-mini__artist" title={now.artist}>
          {now.artist}
        </span>
      </div>
      <div className="dc-mini__controls">
        <button aria-label={t("Zurück")} onClick={() => control("prev")}>
          <SkipBack />
        </button>
        <button aria-label={now.playing ? t("Pause") : t("Abspielen")} onClick={() => control("toggle")}>
          {now.playing ? <Pause /> : <Play />}
        </button>
        <button aria-label={t("Weiter")} onClick={() => control("next")}>
          <SkipForward />
        </button>
      </div>
      {pct != null && (
        <span className="dc-mini__meter" aria-hidden>
          <span style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      )}
    </div>
  );
}

function TimerBlock({ now }: { now: Date }) {
  const timers = useTimers((s) => s.timers);
  const start = useTimers((s) => s.start);
  const cancel = useTimers((s) => s.cancel);
  useEffect(() => {
    void useTimers.getState().init();
  }, []);
  if (timers.length === 0) {
    return (
      <div className="dc-mini__row dc-mini__timerrow">
        <span className="dc-mini__label">
          <Timer className="dc-mini__icon" /> {t("Timer")}
        </span>
        <span className="dc-mini__chips">
          {QUICK_TIMERS.map((m) => (
            <button key={m} title={t("{m} Min.", { m })} onClick={() => void start(t("{m} Min.", { m }), m * 60)}>
              {m}′
            </button>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div className="dc-mini__group">
      {timers.map((tm) => {
        const left = Math.max(0, (new Date(tm.endsAt).getTime() - now.getTime()) / 1000);
        return (
          <div key={tm.id} className="dc-mini__row is-strong dc-mini__timerrow">
            <span className="dc-mini__label" title={tm.label}>
              <Timer className="dc-mini__icon" /> {tm.label}
            </span>
            <span className="dc-mini__value">
              {formatClock(left)}
              <button className="dc-mini__x" aria-label={t("Timer abbrechen")} onClick={() => void cancel(tm.id)}>
                <X />
              </button>
            </span>
            <span className="dc-mini__meter" aria-hidden>
              <span style={{ width: `${Math.min(100, (left / tm.durationSecs) * 100)}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function LaunchBlock({ raw }: { raw: string | undefined }) {
  const games = useGames((s) => s.games);
  const launch = useGames((s) => s.launch);
  const ids = parseIdList(raw, MAX_MINI_GAMES);
  // Ohne eigene Auswahl: die ersten Favoriten
  const picked = ids
    ? ids.map((id) => games.find((g) => g.id === id)).filter((g) => g != null)
    : games.filter((g) => g.favorite).slice(0, MAX_MINI_GAMES);
  if (picked.length === 0) return <Row label={t("Schnellstart")} value={t("Keine Spiele gewählt")} muted />;
  return (
    <div className="dc-mini__buttons">
      {picked.map((g) => (
        <button key={g.id} disabled={!g.exeExists} title={t("{name} starten", { name: g.name })} onClick={() => void launch(g.id)}>
          <Play /> <span>{g.name}</span>
        </button>
      ))}
    </div>
  );
}

function CommandBlock({ raw }: { raw: string | undefined }) {
  const actions = useCommand((s) => s.actions);
  const run = useCommand((s) => s.run);
  const [done, setDone] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    if (!useCommand.getState().loaded) void useCommand.getState().load();
  }, []);
  const enabled = actions.filter((a) => a.enabled);
  const ids = parseIdList(raw, MAX_MINI_ACTIONS);
  const picked = ids ? ids.map((id) => enabled.find((a) => a.id === id)).filter((a) => a != null) : enabled.slice(0, 3);
  if (picked.length === 0) return <Row label="COMMAND" value={t("Keine Aktionen")} muted />;
  return (
    <div className="dc-mini__buttons">
      {picked.map((a) => (
        <button
          key={a.id}
          title={a.description || a.name}
          disabled={busy === a.id}
          onClick={() => {
            setBusy(a.id);
            void run(a.id).finally(() => {
              setBusy(null);
              setDone(a.id);
              window.setTimeout(() => setDone((d) => (d === a.id ? null : d)), 2000);
            });
          }}
        >
          {busy === a.id ? <Loader2 className="dc-spin" /> : done === a.id ? <Check /> : <Play />} <span>{a.name}</span>
        </button>
      ))}
    </div>
  );
}
