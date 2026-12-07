import { describe, expect, it } from "vitest";
import type { ProjectSummary } from "../../lib/types";
import { deadlineText, matchesFilter, matchesQuery, progressOf, sortProjects } from "./overview";

const p = (id: number, extra: Partial<ProjectSummary> = {}): ProjectSummary => ({
  id,
  name: `P${id}`,
  kind: "modding",
  status: "active",
  color: "#E04444",
  description: "",
  notes: "",
  gameIds: [],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: `2026-12-0${id}T00:00:00Z`,
  deadline: null,
  archived: false,
  tasksTodo: 0,
  tasksDoing: 0,
  tasksDone: 0,
  tasksOverdue: 0,
  nextDue: null,
  resources: 0,
  milestonesTotal: 0,
  milestonesDone: 0,
  ...extra,
});

describe("Projektübersicht", () => {
  it("berechnet den Fortschritt aus Aufgaben, sonst aus Meilensteinen", () => {
    expect(progressOf(p(1, { tasksTodo: 1, tasksDoing: 1, tasksDone: 2 }))).toBe(50);
    expect(progressOf(p(1, { milestonesTotal: 4, milestonesDone: 1 }))).toBe(25);
    expect(progressOf(p(1))).toBe(0);
  });

  it("zeigt Archiviertes nur im Archiv", () => {
    const a = p(1, { archived: true, status: "done" });
    expect(matchesFilter(a, "archive")).toBe(true);
    expect(matchesFilter(a, "all")).toBe(false);
    expect(matchesFilter(a, "done")).toBe(false);
    expect(matchesFilter(p(2), "open")).toBe(true);
    expect(matchesFilter(p(2, { status: "idea" }), "open")).toBe(false);
  });

  it("sucht in Name und Beschreibung", () => {
    const x = p(1, { name: "Skyrim-Mod", description: "4K Texturen" });
    expect(matchesQuery(x, "skyrim")).toBe(true);
    expect(matchesQuery(x, "textur")).toBe(true);
    expect(matchesQuery(x, "fallout")).toBe(false);
  });

  it("sortiert nach Bearbeitung, Name, Deadline und Fortschritt", () => {
    const list = [
      p(1, { name: "Beta", deadline: "2027-03-01", tasksDone: 1, tasksTodo: 3 }),
      p(3, { name: "alpha", tasksDone: 3, tasksTodo: 1 }),
      p(2, { name: "Gamma", deadline: "2027-01-01" }),
    ];
    expect(sortProjects(list, "recent").map((x) => x.id)).toEqual([3, 2, 1]);
    expect(sortProjects(list, "name").map((x) => x.name)).toEqual(["alpha", "Beta", "Gamma"]);
    expect(sortProjects(list, "deadline").map((x) => x.id)).toEqual([2, 1, 3]);
    expect(sortProjects(list, "progress").map((x) => x.id)).toEqual([3, 1, 2]);
  });

  it("beschreibt die Deadline", () => {
    const today = "2026-12-07";
    expect(deadlineText("2026-12-07", today)).toBe("heute");
    expect(deadlineText("2026-12-08", today)).toBe("morgen");
    expect(deadlineText("2026-12-19", today)).toBe("noch 12 Tage");
    expect(deadlineText("2026-12-06", today)).toBe("1 Tag überfällig");
    expect(deadlineText("2026-12-01", today)).toBe("6 Tage überfällig");
  });
});
