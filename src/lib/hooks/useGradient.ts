// Eingeschalteter Farbverlauf für App und Mini-Modus.
import { useMemo } from "react";
import { useSetting } from "../store/settings";
import { activeGradient, GRADIENT_ON_SETTING, GRADIENT_SETTING } from "../theme";

export function useGradient(): string[] | null {
  const on = useSetting(GRADIENT_ON_SETTING, "0");
  const value = useSetting(GRADIENT_SETTING, "");
  return useMemo(() => activeGradient(on, value), [on, value]);
}
