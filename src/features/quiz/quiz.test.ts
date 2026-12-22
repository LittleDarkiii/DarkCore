import { describe, expect, it } from "vitest";
import type { Achievement, Game, MusicStats, Stats } from "../../lib/types";
import { BANK, questionsOf, type GameQuizId } from "./bank";
import { bankRound, mixedRound, ROUND, type Question } from "./engine";
import { gamingQuestions, musicQuestions } from "./personal";

const QUIZZES = Object.keys(BANK) as GameQuizId[];

function valid(q: Question) {
  const answers = [q.right, ...q.wrong].map((a) => a.trim().toLowerCase());
  expect(q.wrong, q.id).toHaveLength(3);
  expect(new Set(answers).size, `${q.id}: ${answers.join(" / ")}`).toBe(4);
  expect(answers.every(Boolean) && !!q.text.trim(), q.id).toBe(true);
}

describe("Fragenkatalog", () => {
  it("hat den versprochenen Umfang", () => {
    expect(QUIZZES.map((q) => BANK[q].length)).toEqual([40, 40, 25, 40]);
  });

  it("jede Frage ist in beiden Sprachen vollständig und eindeutig", () => {
    for (const quiz of QUIZZES) {
      expect(new Set(BANK[quiz].map((r) => r[0])).size).toBe(BANK[quiz].length);
      for (const row of BANK[quiz]) {
        expect(row, row[0]).toHaveLength(9);
        expect(row[1] !== row[2] && row[7] !== row[8], `${quiz}:${row[0]}`).toBe(true);
      }
      for (const lang of ["de", "en"] as const) {
        for (const q of questionsOf(quiz, lang)) {
          valid(q);
          expect(q.why.trim(), q.id).not.toBe("");
          expect([q.right, ...q.wrong].some((a) => a.includes("|")), q.id).toBe(false);
        }
      }
    }
  });
});

describe("Runde", () => {
  it("zieht ungesehene Fragen vor und mischt die Antworten vollständig", () => {
    const all = questionsOf("fortnite", "de");
    const seen = Object.fromEntries(all.slice(0, 15).map((q) => [q.id, "2026-12-01T10:00:00Z"]));
    const round = bankRound(all, seen);
    expect(round).toHaveLength(ROUND);
    expect(round.some((q) => q.id in seen)).toBe(false);
    for (const q of round) expect([...q.answers].sort()).toEqual([q.right, ...q.wrong].sort());
  });

  it("wechselt bei persönlichen Fragen die Art", () => {
    const make = (kind: string, n: number): Question[] => Array.from({ length: n }, (_, i) => ({ id: `${kind}${i}`, kind, text: "?", right: "a", wrong: ["b", "c", "d"], why: "" }));
    const round = mixedRound([...make("viel", 50), ...make("wenig", 3)]);
    expect(round).toHaveLength(ROUND);
    expect(round.filter((q) => q.kind === "wenig")).toHaveLength(3);
    expect(new Set(round.map((q) => q.id)).size).toBe(ROUND);
    expect(mixedRound([])).toEqual([]);
  });
});

const music = (n: number): MusicStats =>
  ({
    topTracks: Array.from({ length: n }, (_, i) => ({ title: `Song ${i}`, artist: `Band ${i}`, album: `Album ${i}`, plays: 100 - i * 10, secs: 1000, art: null })),
    topArtists: Array.from({ length: n }, (_, i) => ({ artist: `Band ${i}`, plays: 10, secs: 9000 - i * 1000 })),
    topAlbums: Array.from({ length: n }, (_, i) => ({ album: `Album ${i}`, artist: `Band ${i}`, plays: 10, secs: 5000, art: `a${i}.jpg` })),
  }) as unknown as MusicStats;

describe("Persönliche Fragen", () => {
  it("Musik: nur gültige Fragen, bei zu wenig Daten keine", () => {
    const q = musicQuestions(music(8), music(8));
    expect(q.length).toBeGreaterThanOrEqual(ROUND);
    q.forEach(valid);
    expect(new Set(q.map((x) => x.kind))).toContain("cover");
    expect(musicQuestions(music(3), null)).toEqual([]);
  });

  it("Musik: bei Gleichstand keine „Was mehr?“-Frage", () => {
    const m = music(6);
    m.topArtists.forEach((a) => (a.secs = 1000));
    m.topTracks.forEach((s) => (s.plays = 5));
    expect(musicQuestions(m, null).some((q) => q.kind.startsWith("most"))).toBe(false);
  });

  it("Gaming: Spielzeit, längste Sitzung und Erfolge ohne versteckte", () => {
    const games = Array.from({ length: 6 }, (_, i) => ({ id: i, name: `Spiel ${i}` })) as Game[];
    const stats = {
      perGame: games.map((g, i) => ({ gameId: g.id, secs: (60 - i * 10) * 3600, sessions: 3, lastPlayed: `2026-12-0${i + 1}T10:00:00Z` })),
      longestSession: { gameId: 0, startedAt: "2026-12-01T10:00:00Z", durationSecs: 18000 },
    } as unknown as Stats;
    const sessions = Array.from({ length: 6 }, (_, i) => ({ startedAt: `2026-12-0${i + 1}T10:00:00Z` })) as never[];
    const ach = (id: string, category: string, name: string | null) => ({ id, category, name, description: name && `Text ${id}`, unlockedAt: null }) as unknown as Achievement;
    const achievements = [ach("a", "game", "A"), ach("b", "total", "B"), ach("c", "games", "C"), ach("d", "streak", "D"), ach("h", "hidden", null)];
    const q = gamingQuestions({ stats, games, sessions, achievements });
    q.forEach(valid);
    expect(q.find((x) => x.kind === "recent")!.right).toBe("Spiel 5");
    expect(q.find((x) => x.id === "gaming:longest-game")!.right).toBe("Spiel 0");
    expect(q.some((x) => x.id.endsWith(":h"))).toBe(false);
    expect(q.filter((x) => x.kind === "ach-name")).toHaveLength(4);
    expect(gamingQuestions({ stats: null, games: [], sessions: [], achievements: [] })).toEqual([]);
  });
});
