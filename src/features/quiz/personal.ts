// Persönliche Quiz: Fragen aus deiner Musik, Spielzeit und deinen Erfolgen. Alles bleibt auf dem PC.
import { formatDate, formatPlaytime } from "../../lib/format";
import { t } from "../../lib/i18n";
import type { Achievement, Game, MusicStats, PlaySession, Stats } from "../../lib/types";
import { shuffle, type Pic, type Question, type Rng } from "./engine";

/** Mindestens so viele Fragen müssen möglich sein, sonst zeigt die Seite, was noch fehlt. */
export const MIN_PERSONAL = 10;
/** Bei „Was mehr?“ muss der Abstand klar sein, sonst wäre die Frage unfair. */
const CLEAR_LEAD = 1.15;

const file = (path: string | null | undefined, shape?: "tall" | "round"): Pic | undefined => (path ? { kind: "file", file: path, ...(shape && { shape }) } : undefined);

/** Antwortbilder nur, wenn es für alle vier eins gibt – sonst wäre das Bild ein Hinweis. */
function answerPics(answers: string[], of: (answer: string) => Pic | undefined): Pick<Question, "answerPics"> {
  const found = answers.flatMap((a) => {
    const pic = of(a);
    return pic ? [[a, pic] as const] : [];
  });
  return found.length === answers.length ? { answerPics: Object.fromEntries(found) } : {};
}

/** Kurze feste Kennung (steht in der Datenbank, damit Fragen rotieren) statt langer Song- und Albumtitel */
export function shortId(prefix: string, text: string): string {
  let a = 5381;
  let b = 52711;
  for (const ch of text.toLowerCase()) {
    a = (Math.imul(a, 33) ^ ch.codePointAt(0)!) >>> 0;
    b = (Math.imul(b, 31) + ch.codePointAt(0)!) >>> 0;
  }
  return `${prefix}:${a.toString(36)}${b.toString(36)}`;
}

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

/** Zeiträume, aus denen Musikfragen entstehen. Mehr Zeiträume = mehr verschiedene Fragen. */
export interface MusicData {
  all: MusicStats;
  month?: MusicStats | null;
  week?: MusicStats | null;
  /** Frühere Monate: nur für Songs, Alben und Künstler, nicht für „Was am meisten?“ */
  earlier?: MusicStats[];
  /** Künstler → Bilddatei */
  images?: Record<string, string | null>;
}

const uniqueBy = <T,>(list: T[], key: (x: T) => string): T[] => [...new Map(list.map((x) => [key(x).toLowerCase(), x] as const).reverse()).values()].reverse();

export function musicQuestions({ all, month, week, earlier = [], images = {} }: MusicData, rng: Rng = Math.random): Question[] {
  const out: Question[] = [];
  const scopes = [all, month, week, ...earlier].filter((s): s is MusicStats => !!s);
  // „all“ zuerst: Spielzahlen und Hörzeiten in den Erklärungen gelten insgesamt
  const songs = uniqueBy(scopes.flatMap((s) => s.topTracks.map((x) => ({ ...x, total: s === all }))), (x) => `${x.title}|${x.artist}`);
  const albums = uniqueBy(scopes.flatMap((s) => s.topAlbums.map((x) => ({ ...x, total: s === all }))), (x) => `${x.album}|${x.artist}`).filter((x) => x.album.trim());
  const artists = uniqueBy(scopes.flatMap((s) => s.topArtists.map((a) => a.artist)), (a) => a);
  const artistPic = (name: string) => file(images[name], "round");
  const artOf = (title: string) => file(songs.find((s) => s.title === title)?.art);
  const push = (q: Omit<Question, "wrong"> & { wrong: string[] | null }) => q.wrong && out.push({ ...q, wrong: q.wrong });

  for (const s of songs) {
    const wrong = s.artist.trim() ? three(artists, s.artist, rng) : null;
    push({
      id: shortId("music:artist", `${s.title}|${s.artist}`),
      kind: "artist",
      text: t("Von wem ist „{title}“?", { title: s.title }),
      right: s.artist,
      wrong,
      why: s.total ? t("Diesen Song hast du schon {n}-mal gehört.", { n: s.plays }) : t("Aus dem Album „{album}“.", { album: s.album || s.title }),
      // Auf dem Cover steht oft der Name
      pic: file(s.art) ?? { kind: "motif", spec: "i:Music:p" },
      hidePic: !!s.art,
      ...(wrong && answerPics([s.artist, ...wrong], artistPic)),
    });
  }
  for (const al of albums) {
    const others = albums.map((x) => x.album);
    const wrong = al.artist.trim() ? three(artists, al.artist, rng) : null;
    push({
      id: shortId("music:albumartist", `${al.album}|${al.artist}`),
      kind: "album",
      text: t("Welcher Künstler steckt hinter dem Album „{album}“?", { album: al.album }),
      right: al.artist,
      wrong,
      why: al.total ? t("Davon hast du bisher {time} gehört.", { time: formatPlaytime(al.secs) }) : `${al.album} · ${al.artist}`,
      pic: file(al.art) ?? { kind: "motif", spec: "i:Disc3:p" },
      hidePic: !!al.art,
      ...(wrong && answerPics([al.artist, ...wrong], artistPic)),
    });
    if (al.art) {
      push({
        id: shortId("music:cover", `${al.album}|${al.artist}`),
        kind: "cover",
        text: t("Welches Album ist das?"),
        right: al.album,
        wrong: three(others, al.album, rng),
        why: `${al.album} · ${al.artist}`,
        pic: file(al.art),
        hidePic: true,
      });
    }
  }
  const texts = {
    all: [t("Wen von diesen hast du insgesamt am längsten gehört?"), t("Welcher dieser Songs lief bei dir am häufigsten?")],
    month: [t("Wen hast du in den letzten 30 Tagen am längsten gehört?"), t("Welcher Song lief in den letzten 30 Tagen am häufigsten?")],
    week: [t("Wen hast du letzte Woche am längsten gehört?"), t("Welcher Song lief letzte Woche am häufigsten?")],
  };
  const most = (stats: MusicStats, scope: keyof typeof texts) => {
    for (const [first, ...rest] of mostOf(stats.topArtists.filter((a) => a.artist.trim()), (a) => a.secs, rng, 3)) {
      out.push({
        id: shortId(`music:most-artist-${scope}`, first!.artist),
        kind: `most-artist-${scope}`,
        text: texts[scope][0]!,
        right: first!.artist,
        wrong: rest.map((r) => r.artist),
        why: t("{name}: {time}", { name: first!.artist, time: formatPlaytime(first!.secs) }),
        pic: { kind: "motif", spec: "i:MicVocal:p" },
        ...answerPics([first!.artist, ...rest.map((r) => r.artist)], artistPic),
      });
    }
    const seenTitles = new Set<string>();
    const tracks = stats.topTracks.filter((s) => !seenTitles.has(s.title.toLowerCase()) && seenTitles.add(s.title.toLowerCase()));
    for (const [first, ...rest] of mostOf(tracks, (s) => s.plays, rng, 3)) {
      out.push({
        id: shortId(`music:most-song-${scope}`, `${first!.title}|${first!.artist}`),
        kind: `most-song-${scope}`,
        text: texts[scope][1]!,
        right: first!.title,
        wrong: rest.map((r) => r.title),
        why: t("{title} lief {n}-mal.", { title: first!.title, n: first!.plays }),
        pic: { kind: "motif", spec: "i:Music:p" },
        ...answerPics([first!.title, ...rest.map((r) => r.title)], artOf),
      });
    }
  };
  most(all, "all");
  if (month) most(month, "month");
  if (week) most(week, "week");
  return out;
}

export function gamingQuestions(
  data: { stats: Stats | null; games: Game[]; sessions: PlaySession[]; achievements: Achievement[] },
  rng: Rng = Math.random,
): Question[] {
  const out: Question[] = [];
  const coverOf = (name: string) => file(data.games.find((g) => g.name === name)?.coverPath, "tall");
  const covers = (answers: string[]) => answerPics(answers, coverOf);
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
      pic: { kind: "motif", spec: "i:Hourglass:o" },
      ...covers([first!.name, ...rest.map((r) => r.name)]),
    });
  }
  const bySessions = [...played].sort((a, b) => b.sessions - a.sessions);
  for (const [first, ...rest] of mostOf(bySessions, (g) => g.sessions, rng, 3)) {
    out.push({
      id: `gaming:sessions:${first!.gameId}`,
      kind: "sessions",
      text: t("Welches dieser Spiele hast du am häufigsten gestartet?"),
      right: first!.name,
      wrong: rest.map((r) => r.name),
      why: t("{name}: {n} Sitzungen", { name: first!.name, n: first!.sessions }),
      pic: { kind: "motif", spec: "i:Play:c" },
      ...covers([first!.name, ...rest.map((r) => r.name)]),
    });
  }
  // Unscharfe Cover aus der Bibliothek (ohne Varianten, die teilen sich oft ein Cover)
  const withCover = data.games.filter((g) => g.coverPath && g.parentId == null);
  for (const g of withCover) {
    const wrong = three(withCover.map((x) => x.name), g.name, rng);
    if (wrong) out.push({ id: `gaming:cover:${g.id}`, kind: "cover", text: t("Welches Spiel ist das?"), right: g.name, wrong, why: t("Aus deiner Bibliothek."), pic: coverOf(g.name), hidePic: true });
  }
  const recent = [...played].sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed));
  if (recent.length >= 4) {
    const wrong = shuffle(recent.slice(1), rng)
      .slice(0, 3)
      .map((g) => g.name);
    out.push({
      id: `gaming:recent:${recent[0]!.gameId}`,
      kind: "recent",
      text: t("Welches dieser Spiele hast du zuletzt gespielt?"),
      right: recent[0]!.name,
      wrong,
      why: t("Zuletzt am {date}.", { date: formatDate(recent[0]!.lastPlayed) }),
      pic: { kind: "motif", spec: "i:History:c" },
      ...covers([recent[0]!.name, ...wrong]),
    });
  }
  // Stunden schätzen: falsche Antworten liegen deutlich daneben
  for (const g of played.filter((x) => x.secs >= 5 * 3600).slice(0, 12)) {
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
      pic: coverOf(g.name) ?? { kind: "motif", spec: "i:Hourglass:y" },
    });
  }
  const longest = data.stats?.longestSession;
  if (longest) {
    const name = nameOf(longest.gameId);
    const day = formatDate(longest.startedAt);
    const why = t("{time} am {date}", { time: formatPlaytime(longest.durationSecs), date: day });
    const wrongGames = name ? three(played.map((g) => g.name), name, rng) : null;
    if (name && wrongGames) out.push({ id: "gaming:longest-game", kind: "longest", text: t("In welchem Spiel war deine längste Sitzung?"), right: name, wrong: wrongGames, why, pic: { kind: "motif", spec: "i:Timer:r" }, ...covers([name, ...wrongGames]) });
    const wrongDays = three(data.sessions.map((s) => formatDate(s.startedAt)), day, rng);
    if (wrongDays) out.push({ id: "gaming:longest-day", kind: "longest", text: t("An welchem Tag war deine längste Sitzung?"), right: day, wrong: wrongDays, why, pic: (name && coverOf(name)) || { kind: "motif", spec: "i:CalendarDays:r" } });
  }
  const best = data.stats?.bestDay;
  if (best) {
    // Mittags, damit die Zeitzone den Tag nicht verschiebt
    const day = formatDate(`${best.date}T12:00:00`);
    const wrong = three(data.sessions.map((s) => formatDate(s.startedAt)), day, rng);
    if (wrong) out.push({ id: "gaming:best-day", kind: "best-day", text: t("An welchem Tag hast du insgesamt am längsten gespielt?"), right: day, wrong, why: t("{time} am {date}", { time: formatPlaytime(best.secs), date: day }), pic: { kind: "motif", spec: "i:CalendarDays:y" } });
  }
  // Erfolge: gesperrte versteckte haben keinen Namen und fallen damit heraus
  const known = data.achievements.filter((a) => a.name && a.description);
  for (const a of known) {
    // Nicht aus demselben Bereich – sonst wären die Stufen kaum zu unterscheiden
    const others = known.filter((b) => b.category !== a.category);
    // Das Symbol zeigt den Bereich und wäre ein Hinweis, darum erst nach der Antwort scharf
    const badge = { pic: { kind: "badge", id: a.id, category: a.category, tier: a.tier }, hidePic: true } as const;
    const names = three(others.map((b) => b.name!), a.name!, rng);
    const texts = three(others.map((b) => b.description!), a.description!, rng);
    if (names) out.push({ id: `gaming:ach-name:${a.id}`, kind: "ach-name", text: t("Welchen Erfolg gibt es dafür? „{what}“", { what: a.description! }), right: a.name!, wrong: names, ...badge, why: a.unlockedAt ? t("Den hast du schon.") : t("Den hast du noch nicht.") });
    if (texts) out.push({ id: `gaming:ach-text:${a.id}`, kind: "ach-text", text: t("Wofür gibt es den Erfolg „{name}“?", { name: a.name! }), right: a.description!, wrong: texts, ...badge, why: a.unlockedAt ? t("Den hast du schon.") : t("Den hast du noch nicht.") });
  }
  return out;
}
