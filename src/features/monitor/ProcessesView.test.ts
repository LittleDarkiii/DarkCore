import { describe, expect, it } from "vitest";
import { groupProcesses } from "./ProcessesView";

const procs = [
  { pid: 1, name: "chrome.exe", cpu: 2, memory: 100, exe: null, protected: false },
  { pid: 2, name: "Chrome.exe", cpu: 3, memory: 200, exe: "C:\chrome.exe", protected: false },
  { pid: 3, name: "obs64.exe", cpu: 10, memory: 500, exe: null, protected: false },
  { pid: 4, name: "svchost.exe", cpu: 0, memory: 50, exe: null, protected: true },
  { pid: 5, name: "svchost.exe", cpu: 0, memory: 50, exe: null, protected: true },
];

describe("Prozessübersicht", () => {
  it("fasst gleichnamige Prozesse zusammen", () => {
    const rows = groupProcesses(procs, true);
    expect(rows).toHaveLength(3);
    const chrome = rows.find((r) => r.key === "chrome.exe")!;
    expect(chrome).toMatchObject({ cpu: 5, memory: 300, count: 2, pid: null, exe: "C:\chrome.exe", pids: [1, 2], protected: false });
    expect(rows.find((r) => r.key === "svchost.exe")).toMatchObject({ pids: [4, 5], protected: true });
  });

  it("zeigt ohne Zusammenfassen jeden Prozess einzeln", () => {
    expect(groupProcesses(procs, false)).toHaveLength(5);
  });
});
