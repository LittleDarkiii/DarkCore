import { describe, expect, it } from "vitest";
import type { Game } from "../../lib/types";
import { newTrigger, triggerSummary } from "./TriggerEditor";

const games = [{ id: 7, name: "VALORANT", categories: ["Shooter"] } as unknown as Game];

describe("COMMAND-Auslöser", () => {
  it("beschreibt Auslöser verständlich", () => {
    expect(triggerSummary({ ...newTrigger("gameStart"), gameId: 7 }, games)).toBe("Spielstart · VALORANT");
    expect(triggerSummary({ ...newTrigger("gameEnd"), gameId: 7, minMinutes: 30 }, games)).toBe("Spielende · VALORANT · ab 30 Min.");
    expect(triggerSummary({ ...newTrigger("gameEnd"), scope: "category", category: "Shooter" }, games)).toBe(
      "Spielende · Kategorie Shooter",
    );
    expect(triggerSummary({ ...newTrigger("gameStart"), scope: "any", minMinutes: 30 }, games)).toBe("Spielstart · jedes Spiel");
  });
});
