import { describe, expect, it } from "vitest";
import type { FoundGame } from "../../lib/types";
import { groupFound, initialSelection } from "./scan";

const g = (source: FoundGame["source"], name: string, extra: Partial<FoundGame> = {}): FoundGame => ({
  source,
  externalId: name,
  name,
  installPath: `D:\\${name}`,
  launchTarget: `D:\\${name}\\${name}.exe`,
  launchArgs: "",
  inLibrary: false,
  suggestion: source === "windows" || source === "folder",
  likely: false,
  ...extra,
});

describe("Spielesuche", () => {
  const list = [
    g("steam", "Factorio"),
    g("rockstar", "GTA V"),
    g("steam", "Stardew", { inLibrary: true }),
    g("folder", "Gothic", { likely: true }),
    g("folder", "Tools"),
    g("windows", "Farming Simulator 25", { likely: true }),
    g("windows", "Notepad++"),
  ];

  it("teilt in Launcher, Ordner und Vorschläge", () => {
    const r = groupFound(list);
    expect(r.launcher.map((x) => x.name)).toEqual(["Factorio", "GTA V", "Stardew"]);
    expect(r.folder.map((x) => x.name)).toEqual(["Gothic", "Tools"]);
    expect(r.likely.map((x) => x.name)).toEqual(["Farming Simulator 25"]);
    expect(r.other.map((x) => x.name)).toEqual(["Notepad++"]);
  });

  it("wählt nur Launcher-Spiele und erkannte Ordner-Spiele vor – nie Windows-Vorschläge", () => {
    expect([...initialSelection(list)].sort()).toEqual(["folder:Gothic", "rockstar:GTA V", "steam:Factorio"]);
  });

  it("behält beim erneuten Suchen die eigene Auswahl", () => {
    const keep = new Set(["windows:Notepad++", "steam:Factorio"]);
    expect([...initialSelection(list, keep)].sort()).toEqual(["folder:Gothic", "steam:Factorio", "windows:Notepad++"]);
  });
});
