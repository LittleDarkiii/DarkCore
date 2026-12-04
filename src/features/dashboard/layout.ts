// Dashboard-Layout: welche Widgets in welcher Reihenfolge und Breite erscheinen.
// Gespeichert als JSON in der Einstellung "dashboard.layout".
import { resolveOptions, WIDGETS, widgetById, type WidgetOptions, type WidgetSpan } from "./widgets/registry";

export interface LayoutEntry {
  id: string;
  enabled: boolean;
  span: WidgetSpan;
  /** Widget-Einstellungen (nur wenn vom Standard abweichend gesetzt) */
  options?: WidgetOptions;
}

export interface DashboardLayout {
  version: 1;
  widgets: LayoutEntry[];
}

export const LAYOUT_SETTING_KEY = "dashboard.layout";

export function defaultLayout(): DashboardLayout {
  return {
    version: 1,
    widgets: WIDGETS.map((w) => ({ id: w.id, enabled: w.defaultEnabled ?? true, span: w.defaultSpan })),
  };
}

/**
 * Liest ein gespeichertes Layout robust ein:
 * - kaputtes JSON → Standardlayout
 * - unbekannte Widgets (z. B. aus alter Version) → werden ignoriert
 * - neue Widgets (nach einem Update) → werden hinten angehängt (sichtbar je nach Standard)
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
    const saved = (entry as LayoutEntry).options;
    widgets.push({
      id: def.id,
      enabled: (entry as LayoutEntry).enabled !== false,
      span: def.allowedSpans.includes(span) ? span : def.defaultSpan,
      ...(def.options?.length && saved && typeof saved === "object" ? { options: resolveOptions(def, saved) } : {}),
    });
  }
  for (const def of WIDGETS) {
    if (!seen.has(def.id)) widgets.push({ id: def.id, enabled: def.defaultEnabled ?? true, span: def.defaultSpan });
  }
  return { version: 1, widgets };
}

export const serializeLayout = (l: DashboardLayout) => JSON.stringify(l);

/** Verschiebt ein Widget an eine neue Position. */
export function moveWidget(layout: DashboardLayout, from: number, to: number): DashboardLayout {
  const widgets = [...layout.widgets];
  const [item] = widgets.splice(from, 1);
  if (!item) return layout;
  widgets.splice(Math.max(0, Math.min(to, widgets.length)), 0, item);
  return { ...layout, widgets };
}

export function updateWidget(layout: DashboardLayout, id: string, patch: Partial<LayoutEntry>): DashboardLayout {
  return { ...layout, widgets: layout.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
}
