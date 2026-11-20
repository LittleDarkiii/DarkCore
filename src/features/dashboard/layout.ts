// Dashboard-Layout: welche Widgets in welcher Reihenfolge und Breite erscheinen.
// Gespeichert als JSON in der Einstellung "dashboard.layout".
import { WIDGETS, widgetById, type WidgetSpan } from "./widgets/registry";

export interface LayoutEntry {
  id: string;
  enabled: boolean;
  span: WidgetSpan;
}

export interface DashboardLayout {
  version: 1;
  widgets: LayoutEntry[];
}

export const LAYOUT_SETTING_KEY = "dashboard.layout";

export function defaultLayout(): DashboardLayout {
  return {
    version: 1,
    widgets: WIDGETS.map((w) => ({ id: w.id, enabled: true, span: w.defaultSpan })),
  };
}

/**
 * Liest ein gespeichertes Layout robust ein:
 * - kaputtes JSON → Standardlayout
 * - unbekannte Widgets (z. B. aus alter Version) → werden ignoriert
 * - neue Widgets (nach einem Update) → werden hinten angehängt
 * - ungültige Breiten → Standardbreite
 */
export function parseLayout(raw: string | undefined): DashboardLayout {
  if (!raw) return defaultLayout();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaultLayout();
  }
  const list = (parsed as { widgets?: unknown })?.widgets;
  if (!Array.isArray(list)) return defaultLayout();

  const seen = new Set<string>();
  const widgets: LayoutEntry[] = [];
  for (const entry of list) {
    const def = widgetById.get((entry as LayoutEntry)?.id);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    const span = (entry as LayoutEntry).span;
    widgets.push({
      id: def.id,
      enabled: (entry as LayoutEntry).enabled !== false,
      span: def.allowedSpans.includes(span) ? span : def.defaultSpan,
    });
  }
  for (const def of WIDGETS) {
    if (!seen.has(def.id)) widgets.push({ id: def.id, enabled: true, span: def.defaultSpan });
  }
  return { version: 1, widgets };
}
