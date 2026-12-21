import { describe, expect, it } from "vitest";
import { partnerFor, partnersForLibrary } from "./partners";

const game = (name: string, source = "manual", externalId: string | null = null) => ({ name, source, externalId });

describe("Partner-Hinweise", () => {
  it("erscheinen nur bei passenden Spielen", () => {
    expect(partnerFor(game("VALORANT", "riot", "valorant"), {})?.id).toBe("radtrack");
    expect(partnerFor(game("League of Legends", "riot", "league_of_legends"), {})?.id).toBe("radtrack");
    expect(partnerFor(game("Valorant"), {})?.id).toBe("radtrack");
    expect(partnerFor(game("Teamfight Tactics", "riot", "teamfighttactics"), {})).toBeNull();
    expect(partnerFor(game("Elden Ring", "steam", "1245620"), {})).toBeNull();
  });

  it("lassen sich einzeln und ganz abschalten", () => {
    const valo = game("VALORANT", "riot", "valorant");
    expect(partnerFor(valo, { "partners.hidden": '["radtrack"]' })).toBeNull();
    expect(partnerFor(valo, { "partners.show": "0" })).toBeNull();
    expect(partnerFor(valo, { "partners.hidden": "kaputt" })?.id).toBe("radtrack");
  });

  it("erscheinen im Dashboard nur mit passendem Spiel in der Bibliothek", () => {
    expect(partnersForLibrary([game("Elden Ring", "steam"), game("VALORANT", "riot", "valorant")], {}).map((p) => p.id)).toEqual(["radtrack"]);
    expect(partnersForLibrary([game("Elden Ring", "steam")], {})).toEqual([]);
    expect(partnersForLibrary([game("VALORANT")], { "partners.show": "0" })).toEqual([]);
  });
});
