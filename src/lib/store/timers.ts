// Gaming-Timer (laufen im Backend) + Stoppuhr (läuft im Frontend, überlebt Seitenwechsel).
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { TimerInfo } from "../types";
import { toast } from "./toasts";
import { t } from "../i18n";

interface Stopwatch {
  running: boolean;
  /** Zeitpunkt (ms), seit dem die Uhr läuft */
  startedAt: number | null;
  /** Bereits gelaufene Zeit vor dem letzten Start (ms) */
  carried: number;
  laps: number[];
}

interface TimersState {
  timers: TimerInfo[];
  stopwatch: Stopwatch;
  init: () => Promise<void>;
  /** Laufende Timer neu holen (z. B. nach dem Wiederherstellen des Fensters). */
  refresh: () => Promise<void>;
  start: (label: string, secs: number) => Promise<void>;
  cancel: (id: number) => Promise<void>;
  swToggle: () => void;
  swLap: () => void;
  swReset: () => void;
}

/** Kurzer Signalton (ohne Audiodatei) */
function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((item) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.18, ctx.currentTime + item);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + item + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + item);
      osc.stop(ctx.currentTime + item + 0.2);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* Ton ist nur ein Extra */
  }
}

let initialized = false;

export const swElapsed = (sw: Stopwatch, now = Date.now()) =>
  sw.carried + (sw.running && sw.startedAt ? now - sw.startedAt : 0);

export const useTimers = create<TimersState>((set, get) => ({
  timers: [],
  stopwatch: { running: false, startedAt: null, carried: 0, laps: [] },

  init: async () => {
    if (!isTauri() || initialized) return;
    initialized = true;
    try {
      set({ timers: await api.listTimers() });
    } catch {
      /* ignorieren */
    }
    await listen<TimerInfo>("timer://finished", (e) => {
      set({ timers: get().timers.filter((item) => item.id !== e.payload.id) });
      toast.info(t("⏰ Timer abgelaufen: {label}", { label: e.payload.label }));
      beep();
    });
    // Timer, die nicht über diese Seite gestellt wurden (z. B. von einer COMMAND-Aktion)
    await listen<TimerInfo>("timer://started", (e) => {
      if (get().timers.some((item) => item.id === e.payload.id)) return;
      set({ timers: [...get().timers, e.payload] });
    });
  },

  refresh: async () => {
    if (!isTauri()) return;
    try {
      set({ timers: await api.listTimers() });
    } catch {
      /* ignorieren */
    }
  },

  start: async (label, secs) => {
    try {
      const item = await api.startTimer(label, secs);
      // Das Ereignis „timer://started“ kann schneller sein als diese Antwort → nicht doppelt eintragen
      if (!get().timers.some((x) => x.id === item.id)) set({ timers: [...get().timers, item] });
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  cancel: async (id) => {
    set({ timers: get().timers.filter((item) => item.id !== id) });
    try {
      await api.cancelTimer(id);
    } catch {
      /* war schon abgelaufen */
    }
  },

  swToggle: () => {
    const sw = get().stopwatch;
    const now = Date.now();
    set({
      stopwatch: sw.running
        ? { ...sw, running: false, startedAt: null, carried: swElapsed(sw, now) }
        : { ...sw, running: true, startedAt: now },
    });
  },
  swLap: () => {
    const sw = get().stopwatch;
    if (sw.running) set({ stopwatch: { ...sw, laps: [swElapsed(sw), ...sw.laps].slice(0, 20) } });
  },
  swReset: () => set({ stopwatch: { running: false, startedAt: null, carried: 0, laps: [] } }),
}));
