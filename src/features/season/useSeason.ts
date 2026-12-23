// Aktueller Saison-Modus für die Oberfläche. Hauptfenster und Mini-Modus haben je eine eigene Uhr,
// lesen aber dieselben Einstellungen – dadurch wechseln beide gleichzeitig.
import { useEffect } from "react";
import { create } from "zustand";
import { api, isTauri } from "../../lib/api";
import { useSettings } from "../../lib/store/settings";
import { nextCheckMs, pickSeason, pickSpecial, seasonAt, specialAt, type SeasonDef, type SeasonId } from "./seasons";

interface SeasonClock {
  /** Modus nach Datum. Ändert sich nur beim Wechsel, deshalb zeichnet sonst nichts neu. */
  byDate: SeasonId | null;
  /** Special nach Datum (z. B. 24. bis 26.12.) */
  special: SeasonId | null;
  demo: boolean;
}

export const useSeasonClock = create<SeasonClock>(() => ({
  byDate: seasonAt(new Date())?.id ?? null,
  special: specialAt(new Date()),
  // Im Browser beim Entwickeln wie in der Demo (fällt im fertigen Build weg)
  demo: import.meta.env.DEV && !isTauri(),
}));

/** Prüft beim Start, um Mitternacht und wenn das Fenster wieder sichtbar wird (minimiert ist es eingefroren). */
export function startSeasonClock(now: () => Date = () => new Date()): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    clearTimeout(timer);
    const date = now();
    const byDate = seasonAt(date)?.id ?? null;
    const special = specialAt(date);
    const current = useSeasonClock.getState();
    if (byDate !== current.byDate || special !== current.special) useSeasonClock.setState({ byDate, special });
    timer = setTimeout(check, nextCheckMs(date));
  };
  const onVisible = () => document.visibilityState === "visible" && check();
  check();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Einmal je Fenster aufrufen (App und MiniApp) */
export function useSeasonClockRunner() {
  useEffect(() => {
    if (isTauri()) api.appInfo().then((i) => useSeasonClock.setState({ demo: i.demo })).catch(() => undefined);
    return startSeasonClock();
  }, []);
}

export function useSeason(): SeasonDef | null {
  const { byDate, demo } = useSeasonClock();
  return useSettings((s) => pickSeason(s.values, byDate, demo));
}

/** Laufendes Special oder null. Nur `special` steuert Geschenkbox, Weihnachts-Quiz und Roulette. */
export function useSpecial(): SeasonId | null {
  const { special, demo } = useSeasonClock();
  return useSettings((s) => pickSpecial(s.values, special, demo));
}
