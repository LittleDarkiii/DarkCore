import { describe, expect, it } from "vitest";
import type { ModItem, ModProfileEntry } from "../../lib/types";
import { byStatus, searchTerm, switched } from "./list";

const entry = (file: string, status: ModProfileEntry["status"]): ModProfileEntry => ({ file, name: "", version: "1", modId: "", projectId: "", status, localVersion: "" });
const mod = (file: string, enabled: boolean) => ({ file, enabled }) as ModItem;

describe("Mod-Profile teilen", () => {
  it("teilt die Vorschau auf und zählt jede Mod genau einmal", () => {
    const s = byStatus([entry("a", "same"), entry("b", "unsure"), entry("c", "other"), entry("d", "missing")]);
    expect([s.here.length, s.unsure, s.other.length, s.missing.length]).toEqual([2, 1, 1, 1]);
    expect(byStatus([]).missing).toEqual([]);
  });

  it("nennt vor dem Aktivieren nur, was sich wirklich ändert", () => {
    const items = [entry("a", "same"), entry("fehlt", "missing")];
    expect(switched([mod("a", true), mod("b", true), mod("c", false)], { items }).map((m) => m.file)).toEqual(["b"]);
    expect(switched([mod("a", true)], { items })).toEqual([]);
  });

  it("sucht fehlende Mods nach Namen, sonst nach dem Dateinamen ohne Version", () => {
    expect(searchTerm({ ...entry("x.jar", "missing"), name: "Sodium" })).toBe("Sodium");
    expect(searchTerm(entry("sodium-fabric-0.6.0+mc1.21.jar", "missing"))).toBe("sodium fabric");
    expect(searchTerm(entry("Mehr_Kisten.jar", "missing"))).toBe("Mehr Kisten");
  });
});
