import { describe, expect, it } from "vitest";
import { findScrollers, wheelPixels, type ScrollChecks } from "./scrollGuard";

interface Node {
  name: string;
  parent: Node | null;
  root?: boolean;
  scroll?: boolean;
}
const n = (name: string, parent: Node | null, flags: Partial<Node> = {}): Node => ({ name, parent, ...flags });
const checks: ScrollChecks<Node> = { parent: (x) => x.parent, isRoot: (x) => !!x.root, canScroll: (x) => !!x.scroll };

describe("Scroll-Regel", () => {
  const main = n("main", n("body", null), { root: true });
  const card = n("card", main);
  const list = n("list", card, { scroll: true });
  const item = n("item", list);

  it("findet den inneren Bereich und die Seite", () => {
    const r = findScrollers(item, checks);
    expect(r.inner?.name).toBe("list");
    expect(r.root?.name).toBe("main");
  });

  it("ohne inneren Bereich scrollt einfach die Seite", () => {
    expect(findScrollers(card, checks)).toEqual({ inner: null, root: main });
  });

  it("nimmt den innersten Bereich, wenn mehrere verschachtelt sind", () => {
    const outer = n("outer", main, { scroll: true });
    const innerList = n("inner", outer, { scroll: true });
    expect(findScrollers(n("x", innerList), checks).inner?.name).toBe("inner");
  });

  it("außerhalb eines Seiten-Scrollers: kein Eingriff", () => {
    const lone = n("lone", n("body", null), { scroll: true });
    expect(findScrollers(lone, checks)).toEqual({ inner: lone, root: null });
  });

  it("rechnet Mausrad-Zeilen und -Seiten in Pixel um", () => {
    expect(wheelPixels(100, 0, 800)).toBe(100);
    expect(wheelPixels(3, 1, 800)).toBe(120);
    expect(wheelPixels(1, 2, 800)).toBe(800);
  });
});
