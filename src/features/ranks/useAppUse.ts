// Merkt sich für die DARKCORE-Erfolge, an welchem Tag welcher Bereich offen war – nur bei sichtbarem Fenster
// (Autostart im Hintergrund zählt nicht), höchstens ein Eintrag je Tag und Bereich. Dazu der Cheatcode.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { NAV_ITEMS } from "../../app/navigation";
import { api, isTauri } from "../../lib/api";
import { useAchievements } from "../../lib/store/achievements";
import { toast } from "../../lib/store/toasts";
import { t } from "../../lib/i18n";

/** So lange muss ein Bereich offen sein, damit er als besucht gilt */
const STAY_MS = 1500;
const recorded = new Set<string>();

/** Bereich zu einem Pfad: „/games/12“ gehört zu „games“ */
export function areaOf(pathname: string, items: { id: string; path: string }[]): string | null {
  const first = `/${pathname.split("/")[1] ?? ""}`;
  return items.find((i) => i.path === first)?.id ?? null;
}

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
/** Neuer Stand nach einer Taste: wie viele Zeichen des Codes stimmen */
export function konamiStep(at: number, key: string): number {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === KONAMI[at]) return at + 1;
  // Drei- oder viermal „hoch“: Die letzten beiden zählen
  if (at === 2 && k === KONAMI[0]) return 2;
  return k === KONAMI[0] ? 1 : 0;
}
export const KONAMI_LENGTH = KONAMI.length;

export function useAppUse() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (!isTauri()) return;
    const area = areaOf(pathname, NAV_ITEMS);
    if (!area) return;
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = window.setTimeout(() => {
        const key = `${new Date().toDateString()} ${area}`;
        if (recorded.has(key)) return;
        recorded.add(key);
        api
          .recordUse(area)
          .then(() => useAchievements.getState().load())
          .catch(() => recorded.delete(key));
      }, STAY_MS);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pathname]);

  useEffect(() => {
    let at = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("input, textarea, select, [contenteditable]")) return;
      at = konamiStep(at, e.key);
      if (at < KONAMI_LENGTH) return;
      at = 0;
      toast.success(t("+30 Leben. Leider nur hier."));
      if (isTauri()) void api.recordUse("egg:konami").then(() => useAchievements.getState().load()).catch(() => undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
