// Nur beim Entwickeln: ganze Oberfläche im Browser mit Beispieldaten („?mock“, fällt im fertigen Build weg).
// Die Daten schreibt der Test `live_fixture` nach src/dev/fixture.json (nicht im Repository).
import { mockConvertFileSrc, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { CatalogChange, CatalogEntry, ModProfileAction, ModProfileImport, ModsView, StoreGame } from "../lib/types";

export async function startMock() {
  const f = await (await fetch("/src/dev/fixture.json")).json();
  // Rang und Erfolge aus der echten Berechnung (Test `live_rank_fixture`); „?rank=core“ zeigt den CORE-Nutzer
  const which = new URLSearchParams(window.location.search).get("rank") ?? "demo";
  const ranked = await fetch("/src/dev/fixture.rank.json").then((r) => r.json()).then((r) => r[which]).catch(() => null);
  const settings: Record<string, string> = JSON.parse(sessionStorage.getItem("mock.settings") ?? "{}");
  const views: Record<string, ModsView> = f.views;
  const catalog: CatalogEntry[] = f.catalog;
  const now = Math.floor(Date.now() / 1000);
  const store = (id: number): StoreGame | undefined =>
    [...f.browse, ...f.extras.similar, ...Object.values<{ items: { game: StoreGame }[] }>(f.sections).flatMap((s) => s.items.map((i) => i.game)), ...catalog.flatMap((e) => (e.store ? [e.store] : []))].find((g) => g.appId === id);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const change = (a: { id: number | null; game: StoreGame | null; change: CatalogChange }) => {
    let e = catalog.find((x) => (a.id ? x.id === a.id : x.store?.appId === a.game?.appId));
    if (!e && a.game) {
      e = { id: 1000 + catalog.length, name: a.game.name, store: a.game, storeIds: { steam: String(a.game.appId) }, gameIds: [], owned: false, installed: false, favorite: false, rating: null, hidden: false, wish: null, playtimeSecs: 0, lastPlayedAt: null };
      catalog.push(e);
    }
    if (!e) throw "Kein Spiel angegeben";
    const c = a.change;
    if (c.type === "wish") e.wish = c.on ? { addedAt: new Date().toISOString(), priority: 2, note: "" } : null;
    if (c.type === "wishDetails" && e.wish) e.wish = { ...e.wish, priority: c.priority, note: c.note };
    if (c.type === "owned") e.owned = c.on;
    if (c.type === "rating") e.rating = c.value;
    if (c.type === "hidden") e.hidden = c.on;
    return structuredClone(catalog);
  };
  // Profil-Datei „von einem Freund“: je eine Mod vorhanden, in anderer Version und fehlend
  const shared = (key: string): ModProfileImport => {
    const [a, b] = views[key].mods;
    const item = (m: typeof a) => ({ file: m.file, name: m.meta.name, version: m.meta.version, modId: "", projectId: "" });
    return {
      name: "Freundeshof",
      suggested: views[key].profiles.some((p) => p.name === "Freundeshof") ? "Freundeshof Kopie" : null,
      game: views[key].target.name,
      notes: [],
      digest: "x",
      entries: [
        { ...item(a), status: "same", localVersion: a.meta.version },
        { ...item(b), version: "9.0", status: "other", localVersion: b.meta.version },
        { file: "sodium.jar", name: "Sodium", version: "0.6.0", modId: "sodium", projectId: "AANobbMI", status: "missing", localVersion: "" },
      ],
    };
  };
  const profile = (key: string, a: ModProfileAction) => {
    const v = views[key];
    if (a.type === "create") v.profiles.push({ id: 90 + v.profiles.length, name: a.name, active: false, updatedAt: new Date().toISOString(), items: [], missing: [], changed: false, imported: false });
    if (a.type === "import") v.profiles.push({ id: 90 + v.profiles.length, name: a.name, active: false, updatedAt: new Date().toISOString(), items: shared(key).entries, missing: shared(key).entries.filter((e) => e.status === "missing"), changed: false, imported: true });
    if (a.type === "delete") v.profiles = v.profiles.filter((p) => p.id !== a.id);
    if (a.type === "activate") {
      if (a.unsaved === "ask" && v.profiles.some((p) => p.active && p.changed)) throw "unsaved";
      v.profiles.forEach((p) => (p.active = p.id === a.id));
      v.profiles.forEach((p) => p.active && (p.imported = false));
    }
    return structuredClone(v);
  };

  const scan = { enabled: true, autoAdd: false, intervalSecs: 10800, running: false, last: now - 4000, next: now + 6800, report: { found: 214, waiting: ["Satisfactory"], added: [], moved: [], durationMs: 2300, error: null }, waiting: 2 };
  const found = ["Satisfactory", "Farming Simulator 25"].map((name, i) => ({
    game: { source: i ? "folder" : "steam", externalId: `x${i}`, name, installPath: `F:\\Spiele\\${name}`, launchTarget: "", launchArgs: "", inLibrary: false, suggestion: false, likely: true },
    foundAt: new Date().toISOString(),
    ignored: false,
    also: i ? "Landwirtschafts-Simulator 25" : null,
  }));

  // Antworten je Befehl; alles andere liefert eine leere Liste
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const answers: Record<string, (a: any) => unknown> = {
    app_info: () => ({ name: "DARKCORE", version: "0.0.0-mock", identifier: "mock", demo: new URLSearchParams(window.location.search).has("demo") }),
    get_settings: () => ({ "user.name": "Player", "app.onboarded": "1", "module.discovery": "1", "module.mods": "1", "season.auto": "0", ...settings }),
    set_setting: (a) => {
      settings[a.key] = a.value;
      sessionStorage.setItem("mock.settings", JSON.stringify(settings));
    },
    list_modules: () => ["command", "watchdog", "music", "quiz", "discovery", "mods"].map((id) => ({ id, enabled: id === "discovery" || id === "mods", serviceRunning: true })),
    list_games: () => ranked?.games ?? f.games,
    get_game: (a) => f.games.find((g: { id: number }) => g.id === a.id),
    scan_status: () => scan,
    scan_found: () => found,
    catalog_list: () => structuredClone(catalog),
    catalog_enrich: () => 0,
    catalog_change: change,
    discover_section: async (a) => (await wait(300), f.sections[a.kind]),
    discover_tags: () => f.tags,
    discover_browse: async (a) => {
      await wait(300);
      const items = f.browse.filter((g: StoreGame) => g.name.toLowerCase().includes(a.input.term.toLowerCase()));
      return { items, total: a.input.term ? items.length : 5000, more: !a.input.term, fetchedAt: now };
    },
    discover_game: (a) => store(a.appId) ?? Promise.reject("Dieses Spiel zeigt der Steam-Shop nicht (mehr) an"),
    discover_extras: async () => (await wait(500), f.extras),
    mods_targets: () => f.targets,
    mods_view: (a) => structuredClone(views[a.key]),
    mods_toggle: (a) => {
      views[a.key].mods.forEach((m) => a.files.includes(m.file) && (m.enabled = a.on));
      views[a.key].profiles.forEach((p) => p.active && (p.changed = true));
      return structuredClone(views[a.key]);
    },
    mods_remove: (a) => {
      views[a.key].mods = views[a.key].mods.filter((m) => !a.files.includes(m.file));
      return structuredClone(views[a.key]);
    },
    mods_inspect: () => f.preview,
    mods_fetch: () => f.preview,
    mods_commit: (a) => structuredClone(views[a.key]),
    mods_profile: (a) => profile(a.key, a.action),
    mods_profile_inspect: (a) => shared(a.key),
    mods_backups: () => f.backups,
    mods_backup: () => f.backups,
    mods_search: () => f.hits,
    mods_updates: () => ({ updates: [{ file: "demo-minimap-1.4.0.jar", name: "Minikarte Beispiel", current: "1.4.0", available: "1.5.0", published: "2026-12-01T10:00:00Z", kind: "release", changelog: "- Schneller\n- Neue Symbole", url: "", projectId: "p", versionId: "v" }], checked: 2, unknown: ["demo-lib-2.0.0.jar"] }),
    "plugin:dialog|open": (a) => (a.options?.multiple ? ["C:\\Mods\\FS25_DemoZaun.zip"] : "C:\\Mods\\Profil.json"),
    get_scan_folders: () => ["F:\\Spiele"],
    demo_check: () => [],
    ...(ranked && {
      list_achievements: () => ranked.achievements,
      pinned_achievements: (a) => a.ids.flatMap((id: string) => ranked.achievements.find((x: { id: string }) => x.id === id) ?? []),
      recompute_achievements: () => ranked.achievements,
      get_rank: () => ranked.rank,
      get_core: () => ranked.core,
      mark_rank_seen: () => (ranked.rank.promotion = null),
      mark_achievements_seen: (a) => ranked.achievements.forEach((x: { id: string; seen: boolean }) => a.ids.includes(x.id) && (x.seen = true)),
      record_use: (a) => console.info("[mock] record_use", a.area),
    }),
    tracker_status: () => ({ enabled: true, running: [], untrackable: [] }),
    get_stats: () => ({ totalSecs: 360000, todaySecs: 3600, weekSecs: 36000, monthSecs: 90000, sessionCount: 40, avgSessionSecs: 5400, daysPlayed: 30, longestSession: null, bestDay: null, longestStreak: 4, currentStreak: 2, perGame: [], daily: [], weekly: [], monthly: [], perWeekday: [], perHour: [], gameId: null }),
    db_info: () => ({ path: "", dataDir: "", sizeBytes: 1, schemaVersion: 23, games: 16, sessions: 40, perfMinutes: 0, notes: 0, shortcuts: 0, covers: 0, coversBytes: 0 }),
    temperature_status: () => ({ source: null, temperature: null }),
    get_autostart: () => false,
    mini_is_open: () => false,
    music_now: () => null,
    was_restored: () => false,
    ...(window as unknown as { mockAnswers?: Record<string, () => unknown> }).mockAnswers,
  };
  mockWindows(new URLSearchParams(window.location.search).has("mini") ? "mini" : "main");
  mockConvertFileSrc("windows");
  const internals = (window as unknown as { __TAURI_INTERNALS__: { convertFileSrc: (p: string, s?: string) => string } }).__TAURI_INTERNALS__;
  const convert = internals.convertFileSrc;
  internals.convertFileSrc = (p, s) => (/^https:/.test(p) ? p : convert(p, s));
  mockIPC(
    async (cmd, args) => {
      const answer = answers[cmd];
      if (answer) return answer(args);
      if (!cmd.startsWith("plugin:")) console.info("[mock] ohne Antwort:", cmd);
      return /^plugin:/.test(cmd) ? null : [];
    },
    { shouldMockEvents: true },
  );
}
