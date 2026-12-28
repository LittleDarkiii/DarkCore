// Rang und Punkte. Das Backend vergibt sie zusammen mit den Erfolgen, deshalb wird hier nach jedem Laden der Erfolge nachgesehen.
import { useMemo } from "react";
import { create } from "zustand";
import { CORE_STEP, coreShape, RANK_PREVIEW_SETTING, shownRank } from "../../features/ranks/ranks";
import { useSeasonClock } from "../../features/season/useSeason";
import { api, isTauri } from "../api";
import type { CoreDna, RankPromotion, RankState } from "../types";
import { useAchievements } from "./achievements";
import { useSetting } from "./settings";

interface RankStore {
  state: RankState | null;
  core: CoreDna | null;
  /** Der Rang ließ sich nicht laden */
  failed: boolean;
  /** Aufstieg nur vorführen (Demo), ohne etwas zu speichern */
  demoPromotion: RankPromotion | null;
  init: () => void;
  load: () => Promise<void>;
  loadCore: () => Promise<void>;
  markSeen: () => void;
}

let listening = false;

export const useRank = create<RankStore>((set, get) => ({
  state: null,
  core: null,
  failed: false,
  demoPromotion: null,

  init: () => {
    if (!isTauri() || listening) return;
    listening = true;
    useAchievements.subscribe((s, before) => s.list !== before.list && void get().load());
    if (useAchievements.getState().list) void get().load();
  },

  load: async () => {
    if (!isTauri()) return;
    try {
      set({ state: await api.getRank(), failed: false });
      // Der Kern wächst mit der Spielzeit mit, aber nur, wenn ihn schon jemand angesehen hat
      if (get().core) await get().loadCore();
    } catch {
      set({ failed: true });
    }
  },

  loadCore: async () => {
    if (!isTauri()) return;
    try {
      const core = await api.getCore();
      // Gleiche Daten = gleiches Objekt, sonst baute sich die Grafik grundlos neu auf
      if (JSON.stringify(core) !== JSON.stringify(get().core)) set({ core });
    } catch {
      /* dann der neutrale Kern */
    }
  },

  markSeen: () => {
    const state = get().state;
    if (state) set({ state: { ...state, promotion: null } });
    if (isTauri()) void api.markRankSeen().catch(() => undefined);
  },
}));

/** Angezeigter Rang (in der Demo gegebenenfalls die Vorschau, dann ist `preview` gesetzt) */
export function useShownRank() {
  const state = useRank((s) => s.state);
  const demo = useSeasonClock((s) => s.demo);
  const preview = useSetting(RANK_PREVIEW_SETTING, "");
  return useMemo(() => shownRank(state, preview, demo), [state, preview, demo]);
}

/** Hat der Nutzer CORE erreicht? Schaltet die Belohnung frei. */
export const useCoreAwake = () => (useShownRank()?.step ?? 0) >= CORE_STEP;

/** Gestalt des persönlichen Kerns */
export function useCoreShape() {
  const core = useRank((s) => s.core);
  return useMemo(() => coreShape(core), [core]);
}
