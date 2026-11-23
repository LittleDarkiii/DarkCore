import { describe, expect, it } from "vitest";
import type { CommandAction, Game, ProjectSummary } from "../../lib/types";
import { isScriptPath, STEP_TYPES, stepLabel, type LabelContext } from "./meta";

const ctx: LabelContext = {
  games: [{ id: 7, name: "VALORANT" } as Game],
  launchers: [{ id: "riot", name: "Riot Client", exePath: null, installed: true, running: false, custom: false }],
  shortcuts: [{ id: 3, name: "Discord", kind: "url", target: "discord://", args: "", position: 0 }],
  actions: [{ id: 9, name: "Streaming" } as CommandAction],
  projects: [{ id: 4, name: "Texturen-Mod" } as ProjectSummary],
};

describe("COMMAND-Schritte", () => {
  it("beschreibt Schritte verständlich", () => {
    expect(stepLabel({ type: "launchGame", gameId: 7 }, ctx)).toBe("Spiel starten: VALORANT");
    expect(stepLabel({ type: "launchLauncher", launcherId: "riot" }, ctx)).toBe("Launcher starten: Riot Client");
    expect(stepLabel({ type: "openShortcut", shortcutId: 3 }, ctx)).toBe("Schnellzugriff: Discord");
    expect(stepLabel({ type: "wait", seconds: 10 }, ctx)).toBe("10 Sekunden warten");
    expect(stepLabel({ type: "runAction", actionId: 9 }, ctx)).toBe("Aktion ausführen: Streaming");
    expect(stepLabel({ type: "openProject", projectId: 4 }, ctx)).toBe("Projekt öffnen: Texturen-Mod");
    expect(stepLabel({ type: "startProgram", path: "C:\\x\\obs64.exe", args: "" }, ctx)).toBe("Programm starten: obs64.exe");
    expect(stepLabel({ type: "startProgram", path: "C:\\x\\a.PS1", args: "" }, ctx)).toBe("Skript ausführen: a.PS1");
  });

  it("erkennt Skripte, die eine Freigabe brauchen", () => {
    expect(isScriptPath("C:\\a.ps1")).toBe(true);
    expect(isScriptPath("C:\\a.BAT")).toBe(true);
    expect(isScriptPath("C:\\a.cmd")).toBe(true);
    expect(isScriptPath("C:\\a.exe")).toBe(false);
  });

  it("bietet die vereinbarten Schritt-Arten an", () => {
    expect(STEP_TYPES.map((t) => t.type)).toEqual([
      "launchGame",
      "launchLauncher",
      "openShortcut",
      "startProgram",
      "openUrl",
      "openFolder",
      "startTimer",
      "notify",
      "wait",
      "runAction",
      "openProject",
    ]);
    for (const t of STEP_TYPES) expect(t.create().type).toBe(t.type);
  });
});
