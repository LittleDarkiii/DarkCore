// Spielebibliothek im Speicher. Alle Seiten (My Games, Profile, Dashboard) teilen sich diese Liste.
import { create } from "zustand";
import { api, COVER_AUTO_SETTING, isTauri } from "../api";
import { errorText } from "../format";
import type { BacklogStatus, Game, GameInput } from "../types";
import { useSettings } from "./settings";
import { toast } from "./toasts";
import { t } from "../i18n";

/** Automatisches Cover beim Hinzufügen eingeschaltet? (Einstellungen → Cover-Quellen) */
export const autoCoverEnabled = (): boolean => useSettings.getState().values[COVER_AUTO_SETTING] !== "0";

interface GamesState {
  games: Game[];
  loaded: boolean;
  error: string | null;
  load: () => Promise<void>;
  create: (input: GameInput) => Promise<Game>;
  update: (id: number, input: GameInput) => Promise<Game>;
  remove: (id: number) => Promise<void>;
  toggleFavorite: (id: number) => Promise<void>;
  setNotes: (id: number, notes: string) => Promise<void>;
  /** Backlog-Status und Fortschritt (null = aus dem Backlog nehmen) */
  setBacklog: (id: number, status: BacklogStatus | null, progress: number | null) => Promise<void>;
  /** „100 % geschafft“ (nur bei durchgespielten Spielen) */
  setPerfect: (id: number, on: boolean) => Promise<void>;
  /** Spielzeit-Erfassung für ein Spiel; optional bisherige Spielzeit löschen. Gibt gelöschte Sitzungen zurück. */
  setTracking: (id: number, track: boolean, deleteSessions?: boolean) => Promise<number>;
  launch: (id: number) => Promise<void>;
}

const byName = (a: Game, b: Game) => a.name.localeCompare(b.name, "de", { sensitivity: "base" });

export const useGames = create<GamesState>((set, get) => {
  /** Ersetzt (oder ergänzt) ein Spiel in der Liste. */
  const upsert = (game: Game) => {
    const others = get().games.filter((g) => g.id !== game.id);
    set({ games: [...others, game].sort(byName) });
  };

  return {
    games: [],
    loaded: false,
    error: null,

    load: async () => {
      if (!isTauri()) {
        set({ loaded: true });
        return;
      }
      try {
        set({ games: await api.listGames(), loaded: true, error: null });
      } catch (e) {
        set({ loaded: true, error: errorText(e) });
      }
    },

    create: async (input) => {
      const game = await api.createGame(input);
      upsert(game);
      // Ohne eigenes Bild im Hintergrund ein passendes Cover suchen (Fehler stören hier nicht)
      if (!game.coverFile && autoCoverEnabled()) {
        api
          .autoCoverGame(game.id)
          .then((updated) => updated && upsert(updated))
          .catch(() => undefined);
      }
      return game;
    },

    update: async (id, input) => {
      const game = await api.updateGame(id, input);
      upsert(game);
      return game;
    },

    remove: async (id) => {
      await api.deleteGame(id);
      set({ games: get().games.filter((g) => g.id !== id) });
    },

    toggleFavorite: async (id) => {
      const game = get().games.find((g) => g.id === id);
      if (!game) return;
      const favorite = !game.favorite;
      upsert({ ...game, favorite });
      try {
        await api.setGameFavorite(id, favorite);
      } catch (e) {
        upsert(game);
        toast.error(errorText(e));
      }
    },

    setNotes: async (id, notes) => {
      await api.setGameNotes(id, notes);
      const game = get().games.find((g) => g.id === id);
      if (game) upsert({ ...game, notes });
    },

    setPerfect: async (id, on) => {
      const game = get().games.find((g) => g.id === id);
      if (!game) return;
      try {
        await api.setGamePerfect(id, on);
        upsert({ ...game, perfect: on });
      } catch (e) {
        toast.error(errorText(e));
      }
    },

    setBacklog: async (id, status, progress) => {
      const game = get().games.find((g) => g.id === id);
      if (!game) return;
      // „Durchgespielt“ ohne Angabe = 100 % (wie im Backend)
      const p = status == null ? null : status === "completed" && progress == null ? 100 : progress;
      upsert({ ...game, backlogStatus: status, progress: p, backlogUpdatedAt: new Date().toISOString(), perfect: status === "completed" && game.perfect });
      try {
        await api.setGameBacklog(id, status, p);
      } catch (e) {
        upsert(game);
        toast.error(errorText(e));
      }
    },

    setTracking: async (id, track, deleteSessions = false) => {
      const game = get().games.find((g) => g.id === id);
      if (!game) return 0;
      upsert({ ...game, track });
      try {
        // Statistiken danach in der Oberfläche neu laden (useTracker.bump), sonst Kreisverweis der Speicher
        return await api.setGameTracking(id, track, deleteSessions);
      } catch (e) {
        upsert(game);
        toast.error(errorText(e));
        return 0;
      }
    },

    launch: async (id) => {
      const name = get().games.find((g) => g.id === id)?.name ?? t("Spiel");
      try {
        upsert(await api.launchGame(id));
        toast.success(t("{name} wird gestartet", { name }));
      } catch (e) {
        toast.error(errorText(e));
      }
    },
  };
});

/** Ein einzelnes Spiel aus der Liste (oder undefined). */
export const useGame = (id: number) => useGames((s) => s.games.find((g) => g.id === id));
