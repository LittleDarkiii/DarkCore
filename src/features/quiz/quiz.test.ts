import { describe, expect, it } from "vitest";
import type { Achievement, Game, MusicStats, Stats } from "../../lib/types";
import { BANK, questionsOf, type GameQuizId } from "./bank";
import { bankRound, MAX_SAME_KIND, mixedRound, ROUND, type Question } from "./engine";
import { gamingQuestions, musicQuestions } from "./personal";
import { PICTURES } from "./pictures";
import { flagUrl, ICONS, TONES } from "./QuizArt";
import { COLORS, FIXED, SPRITES } from "./sprites";

const QUIZZES = Object.keys(BANK) as GameQuizId[];

function valid(q: Question) {
  const answers = [q.right, ...q.wrong].map((a) => a.trim().toLowerCase());
  expect(q.wrong, q.id).toHaveLength(3);
  expect(new Set(answers).size, `${q.id}: ${answers.join(" / ")}`).toBe(4);
  expect(answers.every(Boolean) && !!q.text.trim(), q.id).toBe(true);
}

describe("Fragenkatalog", () => {
  it("hat den versprochenen Umfang", () => {
    expect(QUIZZES.map((q) => BANK[q].length)).toEqual([66, 63, 43, 70, 31]);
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

describe("Bilder", () => {
  const known = (spec: string) => {
    const [kind, name, extra] = spec.split(":") as [string, string, string | undefined];
    if (kind === "s") return !!SPRITES[name] && (!extra || extra in COLORS);
    if (kind === "b") return name in COLORS;
    if (kind === "f") return !!flagUrl(name);
    if (kind === "c") return /^#[0-9a-f]{6}$/.test(name);
    return kind === "i" && name in ICONS && !!extra && extra in TONES;
  };
  it("jede Frage hat ein gültiges Bild, Antwortbilder gibt es für alle vier", () => {
    for (const quiz of QUIZZES) {
      expect(Object.keys(PICTURES[quiz]).sort()).toEqual(BANK[quiz].map((r) => r[0]).sort());
      for (const [id, row] of Object.entries(PICTURES[quiz])) {
        expect([1, 5], `${quiz}:${id}`).toContain(row.length);
        for (const spec of row) expect(known(spec!), `${quiz}:${id} ${spec}`).toBe(true);
      }
    }
  });
  it("die Farbe der Frage verrät nicht die richtige Antwort", () => {
    for (const quiz of QUIZZES) {
      for (const [id, [question, right, ...wrong]] of Object.entries(PICTURES[quiz])) {
        const tone = question.split(":")[2];
        if (!right || !tone || tone === "n") continue;
        const same = (spec: string) => spec.split(":")[2] === tone;
        expect(question === right || (same(right) && !wrong.some((w) => same(w!))), `${quiz}:${id}`).toBe(false);
      }
    }
  });
  it("Pixelbilder sind 12 × 12 und nutzen nur bekannte Farben", () => {
    for (const [name, [color, rows]] of Object.entries(SPRITES)) {
      expect(color in COLORS, name).toBe(true);
      expect(rows.map((r) => r.length), name).toEqual(Array(12).fill(12));
      expect([...rows.join("")].filter((c) => !"._Xxo".includes(c) && !(c in FIXED)), name).toEqual([]);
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

  it("bringt erst jede Frage einmal, danach neu gemischte Runden", () => {
    const all = questionsOf("minecraft", "de");
    const seen: Record<string, string> = {};
    const play = (n: number) => {
      const ids = bankRound(all, seen).map((q) => q.id);
      ids.forEach((id) => (seen[id] = `2026-12-${String(n + 1).padStart(2, "0")}T10:00:00Z`));
      return ids;
    };
    const first = Array.from({ length: 6 }, (_, i) => play(i));
    expect(new Set(first.flat()).size).toBe(60);
    play(6);
    const later = Array.from({ length: 6 }, (_, i) => play(i + 7));
    // keine spätere Runde ist eine frühere noch einmal
    for (const r of later) for (const f of first) expect(r.filter((id) => f.includes(id)).length).toBeLessThan(ROUND);
    // die gerade gespielte Runde kommt nicht gleich wieder
    for (let i = 1; i < later.length; i++) expect(later[i]!.some((id) => later[i - 1]!.includes(id))).toBe(false);
  });

  it("stellt höchstens drei gleichartige Fragen", () => {
    const all = questionsOf("valorant", "de");
    for (let i = 0; i < 50; i++) expect(bankRound(all, {}).filter((q) => q.kind === "from").length).toBeLessThanOrEqual(MAX_SAME_KIND);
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
    const images = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`Band ${i}`, `b${i}.jpg`]));
    const q = musicQuestions({ all: music(8), week: music(8), images });
    expect(q.length).toBeGreaterThanOrEqual(ROUND);
    q.forEach(valid);
    expect(new Set(q.map((x) => x.kind))).toContain("cover");
    // Kennungen passen in die Datenbank, jede Frage hat ein Bild, Cover bleiben bis zur Antwort unscharf
    expect(new Set(q.map((x) => x.id)).size).toBe(q.length);
    expect(q.every((x) => x.id.length <= 80 && x.pic)).toBe(true);
    expect(q.filter((x) => x.pic?.kind === "file").every((x) => x.hidePic)).toBe(true);
    // Antwortbilder nur vollständig
    const withPics = q.filter((x) => x.answerPics);
    expect(withPics.length).toBeGreaterThan(0);
    for (const x of withPics) expect(Object.keys(x.answerPics!).sort()).toEqual([x.right, ...x.wrong].sort());
    const oneMissing = musicQuestions({ all: music(4), images: { "Band 0": "b0.jpg" } });
    expect(oneMissing.filter((x) => x.kind === "artist").some((x) => x.answerPics)).toBe(false);
    expect(musicQuestions({ all: music(3) })).toEqual([]);
  });

  it("Musik: bei Gleichstand keine „Was mehr?“-Frage", () => {
    const m = music(6);
    m.topArtists.forEach((a) => (a.secs = 1000));
    m.topTracks.forEach((s) => (s.plays = 5));
    expect(musicQuestions({ all: m }).some((q) => q.kind.startsWith("most"))).toBe(false);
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
