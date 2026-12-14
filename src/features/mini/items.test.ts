import { describe, expect, it } from "vitest";
import { DEFAULT_MINI_ITEMS, moveMiniItem, needsMonitor, parseIdList, parseMiniItems, parseMiniLook, toggleMiniItem } from "./items";

describe("Mini-Modus: Auswahl", () => {
  it("liest gespeicherte Auswahl robust ein", () => {
    expect(parseMiniItems(undefined)).toEqual(DEFAULT_MINI_ITEMS);
    expect(parseMiniItems("kaputt")).toEqual(DEFAULT_MINI_ITEMS);
    expect(parseMiniItems('{"a":1}')).toEqual(DEFAULT_MINI_ITEMS);
    expect(parseMiniItems('["gpu","fps","gpu","clock"]')).toEqual(["gpu", "clock"]);
    expect(parseMiniItems("[]")).toEqual([]);
  });

  it("schaltet und verschiebt Einträge", () => {
    expect(toggleMiniItem(["clock"], "net")).toEqual(["clock", "net"]);
    expect(toggleMiniItem(["clock", "net"], "clock")).toEqual(["net"]);
    expect(moveMiniItem(["clock", "cpu", "ram"], "ram", -1)).toEqual(["clock", "ram", "cpu"]);
    expect(moveMiniItem(["clock", "cpu"], "clock", -1)).toEqual(["clock", "cpu"]);
  });

  it("misst nur, wenn Hardware-Werte gewählt sind", () => {
    expect(needsMonitor(["clock", "session"])).toBe(false);
    expect(needsMonitor(["clock", "cpu"])).toBe(true);
  });
});

describe("Mini-Modus: Aussehen und Listen", () => {
  it("liest das Aussehen mit Standardwerten", () => {
    expect(parseMiniLook({})).toEqual({ size: "m", width: "normal", opacity: 100, locked: false, header: true });
    expect(
      parseMiniLook({ "mini.size": "l", "mini.width": "wide", "mini.opacity": "70", "mini.locked": "1", "mini.header": "0" }),
    ).toEqual({ size: "l", width: "wide", opacity: 70, locked: true, header: false });
    expect(parseMiniLook({ "mini.opacity": "55", "mini.size": "xl" })).toMatchObject({ opacity: 100, size: "m" });
  });

  it("liest ID-Listen begrenzt und ohne Doppelte", () => {
    expect(parseIdList(undefined, 3)).toBeNull();
    expect(parseIdList("kaputt", 3)).toBeNull();
    expect(parseIdList("[3,3,1,-2,\"x\",7,9]", 3)).toEqual([3, 1, 7]);
  });

  it("erkennt neue Systemwerte", () => {
    expect(needsMonitor(["music", "timer", "launch"])).toBe(false);
    expect(needsMonitor(["disks"])).toBe(true);
  });
});
