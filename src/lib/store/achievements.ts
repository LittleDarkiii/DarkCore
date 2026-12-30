// Erfolge (Achievements): Das Backend berechnet sie aus den Spielsitzungen, hier liegt der aktuelle Stand.
// Neu geladen wird, wenn sich Spielzeiten oder der Backlog ändern oder das Backend neue Erfolge meldet.
import { emit, listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import type { Achievement } from "../types";
import { useGames } from "./games";
import { useTracker } from "./tracker";

interface AchievementsState {
  list: Achievement[] | null;
  /** Animation ohne echten Erfolg zeigen (Prüffeld der Demo) */
  preview: Achievement[] | null;
  /** Gerade ist eine Einblendung zu sehen (ein Rangaufstieg wartet darauf) */
  showing: boolean;
  init: () => Promise<void>;
  load: () => Promise<void>;
  markSeen: (ids: string[]) => void;
  recompute: () => Promise<void>;
}

let listening = false;
const done = (list: Achievement[]) => list.filter((a) => a.unlockedAt).length;

export const useAchievements = create<AchievementsState>((set, get) => ({
  list: null,
  preview: null,
  showing: false,

  init: async () => {
    if (!isTauri() || listening) return;
    listening = true;
    useTracker.subscribe((s, before) => s.revision !== before.revision && void get().load());
    // Backlog: „Durchgespielt“ kann einen Erfolg freischalten
    const completed = (games: { id: number; backlogStatus: string | null; perfect: boolean }[]) =>
      games
        .filter((g) => g.backlogStatus === "completed")
        .map((g) => (g.perfect ? `${g.id}*` : g.id))
        .join();
    useGames.subscribe((s, before) => s.games !== before.games && completed(s.games) !== completed(before.games) && void get().load());
    await get().load();
    await listen("achievements://changed", () => void get().load());
  },

  load: async () => {
    if (!isTauri()) return;
    try {
      const list = await api.listAchievements();
      const known = get().list;
      set({ list });
      // Dem Mini-Modus Bescheid geben: Hier Freigeschaltetes meldet der Tracker nicht noch einmal
      if (known && done(known) !== done(list)) void emit("achievements://listed");
    } catch {
      /* beim nächsten Anlass erneut */
    }
  },

  markSeen: (ids) => {
    set({ list: get().list?.map((a) => (ids.includes(a.id) ? { ...a, seen: true } : a)) ?? null });
    if (isTauri()) void api.markAchievementsSeen(ids).catch(() => undefined);
  },

  recompute: async () => {
    set({ list: await api.recomputeAchievements() });
    void emit("achievements://listed");
  },
}));

/** Nächster noch offener Serien-Erfolg (`value` ist dort die aktuelle Serie nach den Regeln der Erfolge). */
export function nextStreak(list: Achievement[] | null): { name: string; days: number } | null {
  const next = list?.find((a) => a.category === "streak" && !a.unlockedAt);
  return next?.name ? { name: next.name, days: next.target - next.value } : null;
}
