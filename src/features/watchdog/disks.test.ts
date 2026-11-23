import { describe, expect, it } from "vitest";
import type { DiskStats } from "../../lib/types";
import { disksForRule, normalizeMount } from "./disks";

const disk = (mount: string, removable = false): DiskStats => ({
  mount,
  label: "",
  kind: "SSD",
  removable,
  total: 100,
  available: 50,
  readBps: 0,
  writeBps: 0,
});

describe("Speicherplatz-Regeln", () => {
  it("vereinheitlicht Laufwerksbuchstaben", () => {
    expect(normalizeMount("d:")).toBe("D:\\");
    expect(normalizeMount("D:/")).toBe("D:\\");
    expect(normalizeMount(" ")).toBe("");
  });

  it("prüft alle internen oder genau das gewählte Laufwerk", () => {
    const all = [disk("C:\\"), disk("D:\\"), disk("E:\\", true)];
    expect(disksForRule({ mount: "", enabled: true, threshold: 10 }, all).map((d) => d.mount)).toEqual(["C:\\", "D:\\"]);
    expect(disksForRule({ mount: "e:", enabled: true, threshold: 10 }, all).map((d) => d.mount)).toEqual(["E:\\"]);
    expect(disksForRule({ mount: "F:\\", enabled: true, threshold: 10 }, all)).toEqual([]);
  });
});
