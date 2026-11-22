import { describe, expect, it, vi } from "vitest";

// Tauri-Module gibt es im Test nicht – sie werden für diese reinen Logik-Tests nicht gebraucht.
vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
vi.mock("../api", () => ({ api: {}, isTauri: () => false }));

import { friendlyUpdateError, shouldRecheckUpdates, UPDATE_RECHECK_MS } from "./updates";

describe("shouldRecheckUpdates", () => {
  const now = 1_000_000_000_000;

  it("sucht nach 6 Stunden erneut", () => {
    expect(shouldRecheckUpdates("none", now - UPDATE_RECHECK_MS, now)).toBe(true);
    expect(shouldRecheckUpdates("error", now - UPDATE_RECHECK_MS - 1, now)).toBe(true);
  });

  it("wartet, solange die letzte Suche frisch ist", () => {
    expect(shouldRecheckUpdates("none", now - UPDATE_RECHECK_MS + 60_000, now)).toBe(false);
  });

  it("stört nicht, wenn gerade etwas läuft oder schon ein Update bereitsteht", () => {
    const old = now - 2 * UPDATE_RECHECK_MS;
    expect(shouldRecheckUpdates("checking", old, now)).toBe(false);
    expect(shouldRecheckUpdates("downloading", old, now)).toBe(false);
    expect(shouldRecheckUpdates("available", old, now)).toBe(false);
  });

  it("überlässt die erste Suche dem Start", () => {
    expect(shouldRecheckUpdates("idle", null, now)).toBe(false);
  });
});

describe("friendlyUpdateError", () => {
  it("übersetzt typische Fehler", () => {
    expect(friendlyUpdateError(new Error("signature verification failed"))).toMatch(/Signatur/);
    expect(friendlyUpdateError(new Error("404 Not Found"))).toMatch(/noch keine Version/);
    expect(friendlyUpdateError(new Error("error sending request"))).toMatch(/Keine Verbindung/);
  });
});
