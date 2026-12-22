// Persönliche Quiz: Fragen aus deiner Musik, Spielzeit und deinen Erfolgen. Alles bleibt auf dem PC.
import { formatDate, formatPlaytime } from "../../lib/format";
import { t } from "../../lib/i18n";
import type { Achievement, Game, MusicStats, PlaySession, Stats } from "../../lib/types";
import { shuffle, type Question, type Rng } from "./engine";

/** Mindestens so viele Fragen müssen möglich sein, sonst zeigt die Seite, was noch fehlt. */
export const MIN_PERSONAL = 10;
/** Bei „Was mehr?“ muss der Abstand klar sein, sonst wäre die Frage unfair. */
const CLEAR_LEAD = 1.15;

/** Drei verschiedene falsche Antworten oder null, wenn es nicht genug gibt. */
function three(candidates: string[], right: string, rng: Rng): string[] | null {
  const same = right.trim().toLowerCase();
  const unique = new Map(candidates.filter((c) => c.trim()).map((c) => [c.trim().toLowerCase(), c]));
  unique.delete(same);
  const out = shuffle([...unique.values()], rng).slice(0, 3);
  return out.length === 3 ? out : null;
}

/** „Was davon am meisten?“ – Gruppen mit vier Einträgen, der erste liegt klar vorn. */
function mostOf<T>(sorted: T[], value: (x: T) => number, rng: Rng, count: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < sorted.length && out.length < count; i++) {
    const rest = sorted.slice(i + 1).filter((x) => value(sorted[i]!) >= value(x) * CLEAR_LEAD);
    if (rest.length >= 3) out.push([sorted[i]!, ...shuffle(rest, rng).slice(0, 3)]);
  }
  return out;
}

export function musicQuestions(all: MusicStats, lastWeek: MusicStats | null, rng: Rng = Math.random): Question[] {
  const out: Question[] = [];
  const artists = all.topArtists.map((a) => a.artist);
  const push = (q: Omit<Question, "wrong"> & { wrong: string[] | null }) => q.wrong && out.push({ ...q, wrong: q.wrong });

  for (const s of all.topTracks) {
    push({
      id: `music:artist:${s.title}|${s.artist}`,
      kind: "artist",
      text: t("Von wem ist „{title}“?", { title: s.title }),
      right: s.artist,
      wrong: s.artist.trim() ? three(artists, s.artist, rng) : null,
      why: t("Diesen Song hast du schon {n}-mal gehört.", { n: s.plays }),
    });
  }
  for (const al of all.topAlbums.filter((x) => x.album.trim())) {
    const others = all.topAlbums.map((x) => x.album);
    push({
      id: `music:albumartist:${al.album}|${al.artist}`,
      kind: "album",
      text: t("Welcher Künstler steckt hinter dem Album „{album}“?", { album: al.album }),
      right: al.artist,
      wrong: al.artist.trim() ? three(artists, al.artist, rng) : null,
      why: t("Davon hast du bisher {time} gehört.", { time: formatPlaytime(al.secs) }),
    });
    if (al.art) {
      push({
        id: `music:cover:${al.album}|${al.artist}`,
        kind: "cover",
        text: t("Welches Album ist das?"),
        right: al.album,
        wrong: three(others, al.album, rng),
        why: `${al.album} · ${al.artist}`,
        art: al.art,
      });
    }
  }
  const most = (stats: MusicStats, scope: "all" | "week") => {
    for (const [first, ...rest] of mostOf(stats.topArtists.filter((a) => a.artist.trim()), (a) => a.secs, rng, 3)) {
      out.push({
        id: `music:most-artist:${scope}:${first!.artist}`,
        kind: `most-artist-${scope}`,
        text: scope === "week" ? t("Wen hast du letzte Woche am längsten gehört?") : t("Wen von diesen hast du insgesamt am längsten gehört?"),
        right: first!.artist,
        wrong: rest.map((r) => r.artist),
        why: t("{name}: {time}", { name: first!.artist, time: formatPlaytime(first!.secs) }),
      });
    }
    const seenTitles = new Set<string>();
    const tracks = stats.topTracks.filter((s) => !seenTitles.has(s.title.toLowerCase()) && seenTitles.add(s.title.toLowerCase()));
    for (const [first, ...rest] of mostOf(tracks, (s) => s.plays, rng, 3)) {
      out.push({
        id: `music:most-song:${scope}:${first!.title}|${first!.artist}`,
        kind: `most-song-${scope}`,
        text: scope === "week" ? t("Welcher Song lief letzte Woche am häufigsten?") : t("Welcher dieser Songs lief bei dir am häufigsten?"),
        right: first!.title,
        wrong: rest.map((r) => r.title),
        why: t("{title} lief {n}-mal.", { title: first!.title, n: first!.plays }),
      });
    }
  };
  most(all, "all");
  if (lastWeek) most(lastWeek, "week");
  return out;
}

export function gamingQuestions(
  data: { stats: Stats | null; games: Game[]; sessions: PlaySession[]; achievements: Achievement[] },
  rng: Rng = Math.random,
): Question[] {
  const out: Question[] = [];
  const nameOf = (id: number) => data.games.find((g) => g.id === id)?.name ?? null;
  const played = (data.stats?.perGame ?? []).flatMap((g) => {
    const name = nameOf(g.gameId);
    return name ? [{ ...g, name }] : [];
  });

  for (const [first, ...rest] of mostOf(played, (g) => g.secs, rng, 4)) {
    out.push({
      id: `gaming:most:${first!.gameId}`,
      kind: "most",
      text: t("Welches dieser Spiele hast du am längsten gespielt?"),
      right: first!.name,
      wrong: rest.map((r) => r.name),
      why: t("{name}: {time}", { name: first!.name, time: formatPlaytime(first!.secs) }),
    });
  }
  const recent = [...played].sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed));
  if (recent.length >= 4) {
    out.push({
      id: `gaming:recent:${recent[0]!.gameId}`,
      kind: "recent",
      text: t("Welches dieser Spiele hast du zuletzt gespielt?"),
      right: recent[0]!.name,
      wrong: shuffle(recent.slice(1), rng)
        .slice(0, 3)
        .map((g) => g.name),
      why: t("Zuletzt am {date}.", { date: formatDate(recent[0]!.lastPlayed) }),
    });
  }
  // Stunden schätzen: falsche Antworten liegen deutlich daneben
  for (const g of played.filter((x) => x.secs >= 5 * 3600).slice(0, 4)) {
    const hours = Math.round(g.secs / 3600);
    const label = (h: number) => t("etwa {h} Std.", { h: Math.max(1, Math.round(h)) });
    const factors = shuffle([0.25, 0.5, 1.8, 3], rng).slice(0, 3);
    out.push({
      id: `gaming:hours:${g.gameId}`,
      kind: "hours",
      text: t("Wie lange hast du {name} schon gespielt?", { name: g.name }),
      right: label(hours),
      wrong: factors.map((f) => label(hours * f)),
      why: t("Genau: {time}", { time: formatPlaytime(g.secs) }),
    });
  }
  const longest = data.stats?.longestSession;
  if (longest) {
    const name = nameOf(longest.gameId);
    const day = formatDate(longest.startedAt);
    const why = t("{time} am {date}", { time: formatPlaytime(longest.durationSecs), date: day });
    const wrongGames = name ? three(played.map((g) => g.name), name, rng) : null;
    if (name && wrongGames) out.push({ id: "gaming:longest-game", kind: "longest", text: t("In welchem Spiel war deine längste Sitzung?"), right: name, wrong: wrongGames, why });
    const wrongDays = three(data.sessions.map((s) => formatDate(s.startedAt)), day, rng);
    if (wrongDays) out.push({ id: "gaming:longest-day", kind: "longest", text: t("An welchem Tag war deine längste Sitzung?"), right: day, wrong: wrongDays, why });
  }
  // Erfolge: gesperrte versteckte haben keinen Namen und fallen damit heraus
  const known = data.achievements.filter((a) => a.name && a.description);
  for (const a of known) {
    // Nicht aus demselben Bereich – sonst wären die Stufen kaum zu unterscheiden
    const others = known.filter((b) => b.category !== a.category);
    const names = three(others.map((b) => b.name!), a.name!, rng);
    const texts = three(others.map((b) => b.description!), a.description!, rng);
    if (names) out.push({ id: `gaming:ach-name:${a.id}`, kind: "ach-name", text: t("Welchen Erfolg gibt es dafür? „{what}“", { what: a.description! }), right: a.name!, wrong: names, why: a.unlockedAt ? t("Den hast du schon.") : t("Den hast du noch nicht.") });
    if (texts) out.push({ id: `gaming:ach-text:${a.id}`, kind: "ach-text", text: t("Wofür gibt es den Erfolg „{name}“?", { name: a.name! }), right: a.description!, wrong: texts, why: a.unlockedAt ? t("Den hast du schon.") : t("Den hast du noch nicht.") });
  }
  return out;
}
