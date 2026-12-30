import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Achievement } from "../../lib/types";
import { MAX_PINS, parsePins, togglePin } from "../achievements/achievements";
import { needsMonitor, parseMiniItems, parseMiniShowcase } from "./items";
import { PinsView, RankView } from "./ShowcaseBlock";

const a = (id: string, percent: number, unlockedAt: string | null = null) =>
  ({ id, name: `Erfolg ${id}`, description: "", category: "total", tier: "gold", percent, unlockedAt }) as Achievement;
const steps = Array.from({ length: 25 }, (_, i) => i * 100);

describe("Erfolgs-Vitrine: Favoriten", () => {
  it("nimmt höchstens drei und lässt sich wieder abwählen", () => {
    const all = ["a", "b", "c", "d"];
    let pins: string[] = [];
    for (const id of ["a", "b", "c"]) pins = togglePin(pins, id, all)!;
    expect(pins).toEqual(["a", "b", "c"]);
    expect(pins).toHaveLength(MAX_PINS);
    expect(togglePin(pins, "d", all)).toBeNull();
    expect(togglePin(pins, "b", all)).toEqual(["a", "c"]);
  });

  it("lässt ausgeblendete Favoriten keinen Platz blockieren", () => {
    expect(togglePin(["a", "musik", "c"], "d", ["a", "c", "d"])).toEqual(["a", "c", "d"]);
  });

  it("liest die Auswahl robust ein", () => {
    for (const raw of [undefined, "", "kaputt", '{"a":1}', "[1,null]"]) expect(parsePins(raw)).toEqual([]);
    expect(parsePins('["a","a","b","c","d"]')).toEqual(["a", "b", "c"]);
  });
});

describe("Erfolgs-Vitrine: Anzeige", () => {
  it("zeigt Name und Fortschritt", () => {
    const html = renderToStaticMarkup(<PinsView list={[a("x", 42), a("y", 100, "2026-01-01")]} />);
    for (const s of ["Erfolg x", "42 %", "Erfolg y", "100 %", "width:42%"]) expect(html).toContain(s);
  });

  it("bleibt ohne Favoriten ruhig", () => {
    expect(renderToStaticMarkup(<PinsView list={[]} />)).toContain("Noch keine Favoriten ausgewählt");
  });

  it("zeigt Rang, Punkte und den Weg zum nächsten", () => {
    const html = renderToStaticMarkup(<RankView rank={{ rp: 1125, step: 11, steps }} limit={false} />);
    for (const s of ["GOLD 3", "1125 RP", "noch 75 bis PLATINUM 1", "width:25%"]) expect(html).toContain(s);
  });

  it("zeigt bei CORE und bei einer Spielzeit-Grenze keinen nächsten Rang", () => {
    const core = renderToStaticMarkup(<RankView rank={{ rp: 9000, step: 24, steps }} limit={false} />);
    expect(core).toContain("CORE");
    const limit = renderToStaticMarkup(<RankView rank={{ rp: 1125, step: 11, steps }} limit />);
    for (const html of [core, limit]) expect(html).not.toMatch(/noch|dc-mini__meter/);
    expect(renderToStaticMarkup(<RankView rank={{ rp: 0, step: 0, steps }} limit={false} />)).toContain("IRON 1");
  });

  it("ist ein Baustein wie die anderen und misst nichts", () => {
    expect(parseMiniItems('["showcase","clock"]')).toEqual(["showcase", "clock"]);
    expect(needsMonitor(["showcase"])).toBe(false);
    expect([parseMiniShowcase(undefined), parseMiniShowcase("rank"), parseMiniShowcase("x")]).toEqual(["pins", "rank", "pins"]);
  });
});
