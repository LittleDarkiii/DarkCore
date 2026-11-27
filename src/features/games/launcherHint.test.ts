import { describe, expect, it } from "vitest";
import { launcherHint } from "./launcherHint";

describe("Launcher-Hinweis", () => {
  it("erkennt Riot- und Epic-Spiele", () => {
    expect(launcherHint({ name: "VALORANT", source: "riot", exePath: "C:\\Riot Games\\Riot Client\\RiotClientServices.exe" })?.launcher).toBe("Riot Client");
    expect(launcherHint({ name: "Fortnite", source: "epic", exePath: "com.epicgames.launcher://apps/fn" })?.launcher).toBe("Epic Games Launcher");
    // Von Hand angelegt, aber Startziel zeigt auf den Launcher
    expect(launcherHint({ name: "LoL", source: "manual", exePath: "C:\\Riot\\RiotClientServices.exe" })?.launcher).toBe("Riot Client");
  });

  it("zeigt bei anderen Spielen nichts", () => {
    expect(launcherHint({ name: "Factorio", source: "steam", exePath: "steam://rungameid/427520" })).toBeNull();
    expect(launcherHint({ name: "Gothic", source: "folder", exePath: "D:\\Gothic\\Gothic2.exe" })).toBeNull();
  });

  it("sagt, dass die Spielzeit trotzdem erfasst wird", () => {
    expect(launcherHint({ name: "VALORANT", source: "riot", exePath: "" })?.text).toContain("Spielzeit erfasst DARKCORE trotzdem");
  });
});
