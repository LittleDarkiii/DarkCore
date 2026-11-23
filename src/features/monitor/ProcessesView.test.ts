import { describe, expect, it } from "vitest";
import { groupProcesses } from "./ProcessesView";

const procs = [
  { pid: 1, name: "chrome.exe", cpu: 2, memory: 100, exe: null },
  { pid: 2, name: "Chrome.exe", cpu: 3, memory: 200, exe: "C:\chrome.exe" },
  { pid: 3, name: "obs64.exe", cpu: 10, memory: 500, exe: null },
];

describe("Prozessübersicht", () => {
  it("fasst gleichnamige Prozesse zusammen", () => {
    const rows = groupProcesses(procs, true);
    expect(rows).toHaveLength(2);
    const chrome = rows.find((r) => r.key === "chrome.exe")!;
    expect(chrome).toMatchObject({ cpu: 5, memory: 300, count: 2, pid: null, exe: "C:\chrome.exe" });
  });

  it("zeigt ohne Zusammenfassen jeden Prozess einzeln", () => {
    expect(groupProcesses(procs, false)).toHaveLength(3);
  });
});
