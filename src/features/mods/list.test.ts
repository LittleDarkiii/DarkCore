import { describe, expect, it } from "vitest";
import type { ModIssue, ModItem } from "../../lib/types";
import { NO_FILTER, problemFiles, usesModrinth, visibleMods } from "./list";

const mod = (file: string, p: Partial<ModItem> = {}, meta: Partial<ModItem["meta"]> = {}): ModItem => ({
  file, path: file, enabled: true, folder: false, size: 1, modified: 0, installedAt: null, source: "", url: "", projectId: "", versionId: "", ...p,
  meta: { id: "", name: "", version: "", author: "", description: "", category: "", deps: [], provides: [], loaders: [], descVersion: null, problem: null, ...meta },
});
const issue = (level: ModIssue["level"], ...files: string[]): ModIssue => ({ level, code: "x", title: level, text: "", files });
const files = (l: ModItem[]) => l.map((m) => m.file);

const mods = [
  mod("b.zip", { size: 5, modified: 300 }, { name: "Beta Traktor", author: "Hans", category: "vehicle" }),
  mod("a.zip", { enabled: false, size: 9, modified: 100 }, { name: "Alpha", version: "1.2" }),
  mod("c.zip", { source: "modrinth", installedAt: "2026-01-01T00:00:00Z" }),
];

describe("Mod-Liste", () => {
  it("sucht in Name, Datei, Autor und Version, alle Wörter müssen passen", () => {
    const find = (query: string) => files(visibleMods(mods, { ...NO_FILTER, query }, "name", new Map()));
    expect(find("hans traktor")).toEqual(["b.zip"]);
    expect(find("1.2")).toEqual(["a.zip"]);
    expect(find("c.zip")).toEqual(["c.zip"]);
    expect(find("hans alpha")).toEqual([]);
  });

  it("filtert nach Zustand, Art und Quelle", () => {
    const find = (f: object) => files(visibleMods(mods, { ...NO_FILTER, ...f }, "name", problemFiles([issue("sure", "b.zip")])));
    expect(find({ state: "off" })).toEqual(["a.zip"]);
    expect(find({ state: "problem" })).toEqual(["b.zip"]);
    expect(find({ category: "vehicle" })).toEqual(["b.zip"]);
    expect(find({ source: "modrinth" })).toEqual(["c.zip"]);
    expect(find({ source: "unknown" })).toEqual(["a.zip", "b.zip"]);
  });

  it("sortiert", () => {
    expect(files(visibleMods(mods, NO_FILTER, "name", new Map()))).toEqual(["a.zip", "b.zip", "c.zip"]);
    expect(files(visibleMods(mods, NO_FILTER, "size", new Map()))).toEqual(["a.zip", "b.zip", "c.zip"]);
    expect(files(visibleMods(mods, NO_FILTER, "installed", new Map()))[0]).toBe("c.zip");
  });
});

it("zeigt je Datei den schwersten Befund, fehlende Angaben zählen nicht", () => {
  const p = problemFiles([issue("warning", "a"), issue("sure", "a", "b"), issue("missing", "c")]);
  expect(p.get("a")?.level).toBe("sure");
  expect(p.has("c")).toBe(false);
});

it("Modrinth nur mit bekannter Version und Loader", () => {
  const base = { key: "", name: "", gameId: null, dir: "", managedBy: null, custom: false, canToggle: true, hasMeta: true, links: [] };
  expect(usesModrinth({ ...base, adapter: "minecraft", gameVersion: "1.21", loader: "fabric" })).toBe(true);
  expect(usesModrinth({ ...base, adapter: "minecraft", gameVersion: "1.21", loader: null })).toBe(false);
  expect(usesModrinth({ ...base, adapter: "farming", gameVersion: "1", loader: "x" })).toBe(false);
});
