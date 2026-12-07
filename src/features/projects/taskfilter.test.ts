import { describe, expect, it } from "vitest";
import type { ProjectTask } from "../../lib/types";
import { checklistProgress, isFiltered, matchesTask, NO_FILTER } from "./taskfilter";

const t = (extra: Partial<ProjectTask>): ProjectTask => ({
  id: 1,
  projectId: 1,
  title: "A",
  details: "",
  status: "todo",
  priority: "normal",
  dueDate: null,
  position: 0,
  createdAt: "",
  completedAt: null,
  labels: [],
  checklist: [],
  ...extra,
});
const today = "2026-12-07";

describe("Aufgaben-Filter", () => {
  it("lässt ohne Filter alles durch", () => {
    expect(isFiltered(NO_FILTER)).toBe(false);
    expect(matchesTask(t({}), NO_FILTER, today)).toBe(true);
  });

  it("filtert nach Priorität und Label", () => {
    expect(matchesTask(t({ priority: "high" }), { ...NO_FILTER, priority: "high" }, today)).toBe(true);
    expect(matchesTask(t({ priority: "low" }), { ...NO_FILTER, priority: "high" }, today)).toBe(false);
    expect(matchesTask(t({ labels: [3, 4] }), { ...NO_FILTER, label: 4 }, today)).toBe(true);
    expect(matchesTask(t({ labels: [3] }), { ...NO_FILTER, label: 4 }, today)).toBe(false);
  });

  it("filtert nach Fälligkeit (Erledigtes ist nie überfällig)", () => {
    const f = (due: "overdue" | "week" | "dated" | "none") => ({ ...NO_FILTER, due });
    expect(matchesTask(t({ dueDate: "2026-12-01" }), f("overdue"), today)).toBe(true);
    expect(matchesTask(t({ dueDate: "2026-12-01", status: "done" }), f("overdue"), today)).toBe(false);
    expect(matchesTask(t({ dueDate: "2026-12-07" }), f("overdue"), today)).toBe(false);
    expect(matchesTask(t({ dueDate: "2026-12-07" }), f("week"), today)).toBe(true);
    expect(matchesTask(t({ dueDate: "2026-12-14" }), f("week"), today)).toBe(true);
    expect(matchesTask(t({ dueDate: "2026-12-15" }), f("week"), today)).toBe(false);
    expect(matchesTask(t({ dueDate: "2026-12-15" }), f("dated"), today)).toBe(true);
    expect(matchesTask(t({}), f("none"), today)).toBe(true);
    expect(matchesTask(t({ dueDate: "2026-12-15" }), f("none"), today)).toBe(false);
  });

  it("zählt die Checkliste", () => {
    expect(checklistProgress(t({ checklist: [{ id: 1, text: "a", done: true }, { id: 2, text: "b", done: false }] }))).toEqual([1, 2]);
  });
});
