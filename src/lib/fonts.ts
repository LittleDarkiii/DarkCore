import { t } from "./i18n";
// Schriftarten der Oberfläche (Customization Studio).
// Einstellung „ui.font“:
//   preset:<id>     – mitgelieferter Schriftstil (Überschrift + Text, offline)
//   system:<Name>   – eine in Windows installierte Schrift (für Überschrift und Text)
//   custom:<Datei>  – eigene Schriftdatei, liegt im DARKCORE-Datenordner „fonts“
// Gesetzt werden nur die CSS-Variablen --dc-font-display und --dc-font-ui.

export const FONT_SETTING = "ui.font";
export const DEFAULT_FONT = "preset:darkcore";

const UI_FALLBACK = '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif';

export interface FontPreset {
  id: string;
  name: string;
  description: string;
  display: string;
  ui: string;
}

/** Mitgelieferte Schriftstile – alle unter freier Lizenz (SIL OFL / Apache), Dateien aus @fontsource. */
export const FONT_PRESETS: FontPreset[] = [
  { id: "darkcore", name: "DARKCORE", description: t("Standard: Oxanium für Überschriften, Inter für Text"), display: '"Oxanium Variable"', ui: '"Inter Variable"' },
  { id: "clean", name: t("Klar"), description: t("Inter überall – ruhig und gut lesbar"), display: '"Inter Variable"', ui: '"Inter Variable"' },
  { id: "scifi", name: "Sci-Fi", description: t("Orbitron für Überschriften, Exo 2 für Text"), display: '"Orbitron Variable"', ui: '"Exo 2 Variable"' },
  { id: "tech", name: "Tech", description: t("Rajdhani für Überschriften, Roboto für Text"), display: '"Rajdhani"', ui: '"Roboto Variable"' },
  { id: "sport", name: "Sport", description: t("Exo 2 überall – dynamisch"), display: '"Exo 2 Variable"', ui: '"Exo 2 Variable"' },
  { id: "edge", name: t("Kantig"), description: t("Chakra Petch für Überschriften, Inter für Text"), display: '"Chakra Petch"', ui: '"Inter Variable"' },
];

/** Name, unter dem eine eigene Schriftdatei registriert wird. */
export const CUSTOM_FAMILY = "DC Custom Font";

export type FontChoice =
  | { kind: "preset"; preset: FontPreset }
  | { kind: "system"; family: string }
  | { kind: "custom"; file: string };

/** Einstellungswert lesen – Unbekanntes fällt auf den Standard zurück. */
export function parseFont(value: string | undefined | null): FontChoice {
  const v = (value ?? "").trim();
  const [kind, ...rest] = v.split(":");
  const arg = rest.join(":").trim();
  if (kind === "system" && arg) return { kind: "system", family: arg };
  if (kind === "custom" && arg) return { kind: "custom", file: arg };
  const preset = FONT_PRESETS.find((p) => p.id === arg) ?? FONT_PRESETS[0]!;
  return { kind: "preset", preset };
}

/** Schriftname sicher für CSS (Anführungszeichen und Steuerzeichen entfernen). */
export function cssFamily(name: string): string {
  return `"${name.replace(/["\\\n\r;{}<>]/g, "").trim()}"`;
}

/** CSS-Werte für Überschrift und Text. */
export function fontStacks(choice: FontChoice): { display: string; ui: string } {
  switch (choice.kind) {
    case "preset":
      return { display: `${choice.preset.display}, ${UI_FALLBACK}`, ui: `${choice.preset.ui}, ${UI_FALLBACK}` };
    case "system": {
      const f = `${cssFamily(choice.family)}, ${UI_FALLBACK}`;
      return { display: f, ui: f };
    }
    case "custom": {
      const f = `"${CUSTOM_FAMILY}", ${UI_FALLBACK}`;
      return { display: f, ui: f };
    }
  }
}

let loadedCustom: string | null = null;

/**
 * Schrift anwenden. Eine eigene Datei wird einmal geladen (`load` liefert die Bytes vom Backend).
 * Schlägt das Laden fehl, bleibt der Standard aktiv und es gibt `false` zurück.
 */
export async function applyFont(value: string | undefined | null, load?: (file: string) => Promise<ArrayBuffer>): Promise<boolean> {
  const root = document.documentElement;
  let choice = parseFont(value);
  if (choice.kind === "custom") {
    try {
      if (loadedCustom !== choice.file) {
        if (!load) throw new Error("kein Lader");
        const face = new FontFace(CUSTOM_FAMILY, await load(choice.file));
        await face.load();
        // Vorherige eigene Schrift ersetzen
        for (const f of document.fonts) if (f.family.replace(/"/g, "") === CUSTOM_FAMILY) document.fonts.delete(f);
        document.fonts.add(face);
        loadedCustom = choice.file;
      }
    } catch {
      choice = parseFont(DEFAULT_FONT);
      const s = fontStacks(choice);
      root.style.setProperty("--dc-font-display", s.display);
      root.style.setProperty("--dc-font-ui", s.ui);
      return false;
    }
  }
  const s = fontStacks(choice);
  root.style.setProperty("--dc-font-display", s.display);
  root.style.setProperty("--dc-font-ui", s.ui);
  return true;
}
