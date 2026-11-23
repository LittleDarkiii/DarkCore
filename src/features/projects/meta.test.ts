import { describe, expect, it } from "vitest";
import { dueState, dueText, todayKey } from "./meta";

describe("Project Manager – Fälligkeit", () => {
  it("bewertet Fälligkeiten", () => {
    expect(dueState("2026-11-20", "2026-11-23")).toBe("overdue");
    expect(dueState("2026-11-23", "2026-11-23")).toBe("today");
    expect(dueState("2026-11-26", "2026-11-23")).toBe("soon");
    expect(dueState("2026-12-24", "2026-11-23")).toBe("later");
  });

  it("beschreibt Fälligkeiten verständlich", () => {
    expect(dueText("2026-11-23", "2026-11-23")).toBe("heute");
    expect(dueText("2026-11-20", "2026-11-23")).toMatch(/^überfällig · 20\. Nov/);
  });

  it("nutzt das lokale Datum", () => {
    expect(todayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
