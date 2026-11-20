import { describe, expect, it } from "vitest";
import { defaultLayout, moveWidget, parseLayout, serializeLayout, updateWidget } from "./layout";

describe("Dashboard-Layout", () => {
  it("fällt bei kaputten Daten auf das Standardlayout zurück", () => {
    expect(parseLayout("kein json")).toEqual(defaultLayout());
    expect(parseLayout(undefined)).toEqual(defaultLayout());
    expect(parseLayout('{"widgets": 5}')).toEqual(defaultLayout());
  });

  it("neue Widgets sind standardmäßig aus, alte bleiben wie sie sind", () => {
    const l = defaultLayout();
    expect(l.widgets.find((w) => w.id === "timer")?.enabled).toBe(false);
    expect(l.widgets.find((w) => w.id === "system")?.enabled).toBe(true);
  });

  it("ignoriert Unbekanntes, korrigiert Breiten und hängt Fehlendes an", () => {
    const raw = JSON.stringify({
      version: 1,
      widgets: [
        { id: "favorites", enabled: false, span: 99 },
        { id: "gibt-es-nicht", enabled: true, span: 4 },
        { id: "system", enabled: true, span: 6 },
      ],
    });
    const l = parseLayout(raw);
    expect(l.widgets[0]).toEqual({ id: "favorites", enabled: false, span: 4 });
    expect(l.widgets[1]).toEqual({ id: "system", enabled: true, span: 6 });
    expect(l.widgets.map((w) => w.id)).not.toContain("gibt-es-nicht");
    expect(l.widgets.length).toBe(defaultLayout().widgets.length);
  });

  it("verschiebt und ändert Widgets ohne das Original zu verändern", () => {
    const l = defaultLayout();
    const moved = moveWidget(l, 0, 2);
    expect(moved.widgets[2]!.id).toBe(l.widgets[0]!.id);
    expect(l.widgets[0]!.id).toBe("playtime");
    const changed = updateWidget(moved, "system", { span: 6 });
    expect(changed.widgets.find((w) => w.id === "system")!.span).toBe(6);
    expect(parseLayout(serializeLayout(changed))).toEqual(changed);
  });
});
