// Mods eines Spiels: Liste, Profile, Konflikte, Updates, Suche und Backups.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, Archive, ArrowLeft, Download, ExternalLink, FolderOpen, Layers, Loader2, Package, Plus, Search, SearchX, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes, formatDate } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ModIssue, ModIssueLevel, ModItem, ModPreview, ModsView } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import { Backups } from "./Backups";
import { InstallDialog } from "./InstallDialog";
import { CATEGORY_LABEL, installedMs, loaderName, nameOf, NO_FILTER, problemFiles, SOURCE_LABEL, visibleMods, type ModFilter, type ModSort } from "./list";
import { ModDetails } from "./ModDetails";
import { Profiles } from "./Profiles";
import { FindMods, Updates } from "./Sources";

type TabId = "mods" | "profiles" | "issues" | "updates" | "find" | "backups";

/** Führt eine Änderung aus und übernimmt den neuen Stand. `null` = fehlgeschlagen (Meldung ist schon gezeigt). */
export type Run = (job: () => Promise<ModsView>, done?: string) => Promise<boolean>;

export function GameMods({ id }: { id: string }) {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as TabId | null) ?? "mods";
  const find = (term: string) => setParams({ spiel: id, tab: "find", q: term }, { replace: true });
  const setTab = (x: TabId) => setParams(x === "mods" ? { spiel: id } : { spiel: id, tab: x }, { replace: true });
  const [view, setView] = useState<ModsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ModPreview | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setView(await api.modsView(id));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);

  const work = useCallback(async <T,>(job: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setProgress(null);
    try {
      return await job();
    } catch (e) {
      toast.error(errorText(e));
      return null;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, []);

  const run: Run = useCallback(
    async (job, done) => {
      const next = await work(job);
      if (!next) {
        void load();
        return false;
      }
      setView(next);
      if (done) toast.success(done);
      return true;
    },
    [work, load],
  );

  const inspect = useCallback(
    async (paths: string[]) => {
      const p = paths.length ? await work(() => api.modsInspect(id, paths)) : null;
      if (p) setPreview(p);
    },
    [id, work],
  );

  useEffect(() => {
    void load();
    if (!isTauri()) return;
    const stops = [
      listen<{ done: number; total: number }>("mods://progress", (e) => setProgress(e.payload)),
      // Nach einem Spielstart oder einer Änderung im Explorer wieder aktuell
      listen("tauri://focus", () => void load()),
    ];
    return () => stops.forEach((s) => void s.then((f) => f()).catch(() => undefined));
  }, [load]);

  if (error) {
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title={t("Mod-Ordner nicht gefunden")}
        text={error}
        action={
          <Link to="/mods">
            <Button variant="secondary" icon={<ArrowLeft />}>
              {t("Alle Spiele")}
            </Button>
          </Link>
        }
      />
    );
  }
  if (!view) {
    return (
      <p className="dc-gd__loading">
        <Loader2 className="dc-spin" /> {t("Mods werden gelesen …")}
      </p>
    );
  }

  const { target: x, mods, issues, profiles } = view;
  const real = issues.filter((i) => i.level !== "missing").length;
  const active = profiles.find((p) => p.active);
  const locked = view.running || busy;

  async function choose() {
    const picked = await openDialog({
      title: t("Mods auswählen"),
      multiple: true,
      filters: [
        { name: t("Mods und Archive"), extensions: ["zip", "jar", "7z", "rar", "scs", "pak", "archive", "dll"] },
        { name: t("Alle Dateien"), extensions: ["*"] },
      ],
    });
    if (picked) await inspect(Array.isArray(picked) ? picked : [picked]);
  }

  const tabs: { id: TabId; label: string; icon: ReactNode; count?: number }[] = [
    { id: "mods", label: t("Mods"), icon: <Package />, count: mods.length },
    { id: "profiles", label: t("Profile"), icon: <Layers />, count: profiles.length },
    { id: "issues", label: t("Prüfung"), icon: <ShieldAlert />, count: real },
    { id: "updates", label: t("Updates"), icon: <Download /> },
    { id: "find", label: t("Mods finden"), icon: <Search /> },
    { id: "backups", label: t("Backups"), icon: <Archive /> },
  ];

  return (
    <>
      <Link to="/mods" className="dc-backlink">
        <ArrowLeft /> {t("Alle Spiele")}
      </Link>
      <header className="dc-modhead">
        <div>
          <h1>{x.name}</h1>
          <p>
            {[loaderName(x.loader), x.adapter !== "farming" && x.gameVersion, active ? t("Profil: {name}", { name: active.name }) + (active.changed ? ` (${t("geändert")})` : "") : null].filter(Boolean).join(" · ")}
          </p>
          <p className="dc-modhead__dir" title={x.dir}>
            {x.dir}
          </p>
        </div>
        <div className="dc-row-gap">
          {x.gameId != null && (
            <Link to={`/games/${x.gameId}`}>
              <Button variant="ghost">{t("Zum Spiel")}</Button>
            </Link>
          )}
          <Button variant="secondary" icon={<FolderOpen />} disabled={!view.exists} onClick={() => void api.modsOpenFolder(id).catch((e) => toast.error(errorText(e)))}>
            {t("Ordner")}
          </Button>
          <Button icon={busy ? <Loader2 className="dc-spin" /> : <Plus />} disabled={locked} onClick={() => void choose()}>
            {t("Mods installieren")}
          </Button>
        </div>
      </header>

      {view.running && (
        <p className="dc-modnote is-warn">
          <AlertTriangle /> {t("Das Spiel läuft gerade. Änderungen an den Mods sind erst nach dem Beenden möglich.")}
        </p>
      )}
      {x.managedBy && (
        <p className="dc-modnote">
          <AlertTriangle /> {t("Diese Instanz gehört zu {name}. Änderungen von hier kennt {name} nicht und kann sie beim nächsten Update überschreiben.", { name: x.managedBy })}
        </p>
      )}
      {busy && progress && progress.total > 0 && (
        <div className="dc-modprogress" role="progressbar" aria-valuenow={Math.round((progress.done / progress.total) * 100)}>
          <i style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }} />
          <span>
            {formatBytes(progress.done)} / {formatBytes(progress.total)}
          </span>
        </div>
      )}

      <div className="dc-segmented dc-games__views" role="tablist" aria-label={t("Ansicht")}>
        {tabs.map((y) => (
          <button key={y.id} role="tab" aria-selected={tab === y.id} className={tab === y.id ? "is-active" : undefined} onClick={() => setTab(y.id)}>
            {y.icon} {y.label}
            {y.count ? <em className="dc-tabcount">{y.count}</em> : null}
          </button>
        ))}
      </div>

      {tab === "mods" && <ModList view={view} locked={locked} run={run} onAdd={() => void choose()} />}
      {tab === "profiles" && <Profiles view={view} locked={locked} run={run} work={work} onFind={find} />}
      {tab === "issues" && <Issues issues={issues} mods={mods} locked={locked} run={run} id={id} canToggle={x.canToggle} />}
      {tab === "updates" && <Updates target={x} locked={locked} work={work} onPreview={setPreview} />}
      {tab === "find" && <FindMods key={params.get("q") ?? ""} start={params.get("q") ?? ""} target={x} mods={mods} locked={locked} work={work} onPreview={setPreview} />}
      {tab === "backups" && <Backups target={x} mods={mods} profiles={profiles} locked={locked} onRestored={load} />}

      <InstallDialog
        preview={preview}
        target={x}
        busy={busy}
        progress={progress}
        onClose={() => {
          if (preview) void api.modsCancel(preview.id).catch(() => undefined);
          setPreview(null);
        }}
        onInstall={async (files) => {
          if (await run(() => api.modsCommit(id, preview!.id, files), tp(files.length, "{n} Mod installiert", "{n} Mods installiert"))) setPreview(null);
        }}
      />
    </>
  );
}

const STEP = 150;

function ModList({ view, locked, run, onAdd }: { view: ModsView; locked: boolean; run: Run; onAdd: () => void }) {
  const { target: x, mods, issues } = view;
  const [filter, setFilter] = useState<ModFilter>(NO_FILTER);
  const [sort, setSort] = useState<ModSort>("name");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(STEP);
  const [detail, setDetail] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string[] | null>(null);
  const problems = useMemo(() => problemFiles(issues), [issues]);
  const shown = useMemo(() => visibleMods(mods, filter, sort, problems), [mods, filter, sort, problems]);
  const cats = [...new Set(mods.map((m) => m.meta.category).filter(Boolean))];
  const sources = [...new Set(mods.map((m) => m.source))];
  const set = (p: Partial<ModFilter>) => {
    setFilter({ ...filter, ...p });
    setLimit(STEP);
  };
  const picked = mods.filter((m) => chosen.has(m.file));
  const files = picked.map((m) => m.file);
  const open = mods.find((m) => m.file === detail) ?? null;

  const toggle = (list: string[], on: boolean) => run(() => api.modsToggle(x.key, list, on));
  const pick = (file: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (!next.delete(file)) next.add(file);
      return next;
    });

  if (!mods.length) {
    return (
      <EmptyState
        icon={<Package />}
        title={t("Noch keine Mods")}
        text={t("Wähle Mod-Dateien aus, einzeln oder als Archiv. Vor dem Installieren siehst du genau, was passiert.")}
        action={
          <Button icon={<Plus />} disabled={locked} onClick={onAdd}>
            {t("Mods installieren")}
          </Button>
        }
      />
    );
  }

  return (
    <>
      <div className="dc-toolbar">
        <div className="dc-search">
          <Search />
          <input className="dc-input" placeholder={t("Name, Datei, Autor oder Version …")} value={filter.query} onChange={(e) => set({ query: e.target.value })} />
        </div>
        <select className="dc-input dc-toolbar__select" aria-label={t("Zustand")} value={filter.state} onChange={(e) => set({ state: e.target.value as ModFilter["state"] })}>
          <option value="">{t("Alle Zustände")}</option>
          <option value="on">{t("Aktiv")}</option>
          <option value="off">{t("Ausgeschaltet")}</option>
          <option value="problem">{t("Mit Befund")}</option>
        </select>
        {cats.length > 0 && (
          <select className="dc-input dc-toolbar__select" aria-label={t("Art")} value={filter.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">{t("Alle Arten")}</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        )}
        {sources.length > 1 && (
          <select className="dc-input dc-toolbar__select" aria-label={t("Quelle")} value={filter.source} onChange={(e) => set({ source: e.target.value })}>
            <option value="">{t("Alle Quellen")}</option>
            {sources.map((s) => (
              <option key={s} value={s || "unknown"}>
                {SOURCE_LABEL[s] ?? s}
              </option>
            ))}
          </select>
        )}
        <select className="dc-input dc-toolbar__select" aria-label={t("Sortieren")} value={sort} onChange={(e) => setSort(e.target.value as ModSort)}>
          <option value="name">{t("Name A–Z")}</option>
          <option value="installed">{t("Zuletzt hinzugefügt")}</option>
          <option value="size">{t("Größte zuerst")}</option>
        </select>
      </div>

      <div className={picked.length ? "dc-modbulk is-on" : "dc-modbulk"}>
        <label>
          <input
            type="checkbox"
            checked={shown.length > 0 && shown.every((m) => chosen.has(m.file))}
            onChange={(e) => setChosen(e.target.checked ? new Set(shown.map((m) => m.file)) : new Set())}
          />
          {picked.length ? t("{n} ausgewählt", { n: picked.length }) : tp(shown.length, "{n} Mod", "{n} Mods")}
        </label>
        {picked.length > 0 && (
          <div className="dc-row-gap">
            {x.canToggle && (
              <>
                <Button size="sm" variant="secondary" disabled={locked} onClick={() => void toggle(files, true)}>
                  {t("Einschalten")}
                </Button>
                <Button size="sm" variant="secondary" disabled={locked} onClick={() => void toggle(files, false)}>
                  {t("Ausschalten")}
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" icon={<Trash2 />} disabled={locked} onClick={() => setRemoving(files)}>
              {t("Entfernen")}
            </Button>
          </div>
        )}
      </div>

      {shown.length ? (
        <ul className="dc-mods">
          {shown.slice(0, limit).map((m) => (
            <Row key={m.file} mod={m} issue={problems.get(m.file)} chosen={chosen.has(m.file)} canToggle={x.canToggle} locked={locked} onPick={() => pick(m.file)} onToggle={(on) => void toggle([m.file], on)} onOpen={() => setDetail(m.file)} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<SearchX />} title={t("Keine Treffer")} text={t("Keine Mod passt zu deiner Suche oder deinen Filtern.")} />
      )}
      {shown.length > limit && (
        <div className="dc-discover__more">
          <Button variant="secondary" onClick={() => setLimit((l) => l + STEP)}>
            {t("Weitere {n} zeigen", { n: Math.min(STEP, shown.length - limit) })}
          </Button>
        </div>
      )}
      {!x.canToggle && <p className="dc-modnote">{t("Bei diesem Spiel lassen sich einzelne Mods nicht ausschalten, nur installieren und entfernen.")}</p>}
      {!x.hasMeta && <p className="dc-modnote">{t("Die Mods dieses Spiels nennen weder Version noch Abhängigkeiten. DARKCORE kann hier deshalb nur Dateien verwalten.")}</p>}

      <ModDetails mod={open} issues={issues} mods={mods} onClose={() => setDetail(null)} onRemove={(f) => (setDetail(null), setRemoving([f]))} locked={locked} />
      <ConfirmDialog
        open={removing != null}
        title={t("Mods entfernen?")}
        message={
          removing?.length === 1
            ? t("„{name}“ wird aus dem Mod-Ordner gelöscht. Ist die automatische Sicherung an, liegt vorher ein Backup bereit. Spielstände, die diese Mod brauchen, laden danach vielleicht nicht mehr richtig.", { name: nameOf(mods.find((m) => m.file === removing[0]) ?? { file: removing[0]!, meta: { name: "" } }) })
            : t("{n} Mods werden aus dem Mod-Ordner gelöscht. Ist die automatische Sicherung an, liegt vorher ein Backup bereit. Spielstände, die diese Mods brauchen, laden danach vielleicht nicht mehr richtig.", { n: removing?.length ?? 0 })
        }
        confirmLabel={t("Entfernen")}
        onConfirm={async () => {
          const list = removing!;
          if (await run(() => api.modsRemove(x.key, list), tp(list.length, "{n} Mod entfernt", "{n} Mods entfernt"))) setChosen(new Set());
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}

function Row({ mod: m, issue, chosen, canToggle, locked, onPick, onToggle, onOpen }: { mod: ModItem; issue?: ModIssue; chosen: boolean; canToggle: boolean; locked: boolean; onPick: () => void; onToggle: (on: boolean) => void; onOpen: () => void }) {
  return (
    <li className={m.enabled ? undefined : "is-off"}>
      <input type="checkbox" checked={chosen} onChange={onPick} aria-label={t("{name} auswählen", { name: nameOf(m) })} />
      <button className="dc-mods__main" onClick={onOpen}>
        <b>{nameOf(m)}</b>
        <span>{[m.meta.author, m.meta.name ? m.file : null].filter(Boolean).join(" · ") || m.file}</span>
      </button>
      {issue && (
        <button className={`dc-level is-${issue.level}`} title={issue.title} onClick={onOpen}>
          <AlertTriangle /> {LEVEL_LABEL[issue.level]}
        </button>
      )}
      <span className="dc-mods__version">{m.meta.version || "—"}</span>
      <span className="dc-mods__date" title={m.installedAt ? t("Mit DARKCORE installiert") : t("Datum der Datei")}>
        {formatDate(new Date(installedMs(m)).toISOString())}
      </span>
      <span className="dc-mods__size">{formatBytes(m.size)}</span>
      {canToggle && <Toggle checked={m.enabled} disabled={locked} onChange={onToggle} label={t("{name} einschalten", { name: nameOf(m) })} hideLabel />}
    </li>
  );
}

// ── Prüfung ─────────────────────────────────────────────────

export const LEVEL_LABEL: Record<ModIssueLevel, string> = {
  sure: t("Konflikt"),
  possible: t("Möglich"),
  warning: t("Hinweis"),
  missing: t("Angaben fehlen"),
};

const LEVELS: { id: ModIssueLevel; title: string; hint: string }[] = [
  { id: "sure", title: t("Sichere Konflikte"), hint: t("Steht so in den Dateien") },
  { id: "possible", title: t("Mögliche Konflikte"), hint: t("Kann Ärger machen, muss aber nicht") },
  { id: "warning", title: t("Hinweise"), hint: t("Auffällig, meist harmlos") },
  { id: "missing", title: t("Angaben fehlen"), hint: t("Hier kann DARKCORE nichts prüfen") },
];

function Issues({ issues, mods, locked, run, id, canToggle }: { issues: ModIssue[]; mods: ModItem[]; locked: boolean; run: Run; id: string; canToggle: boolean }) {
  if (!issues.length) {
    return <EmptyState icon={<ShieldCheck />} title={t("Nichts gefunden")} text={t("DARKCORE vergleicht Kennungen, Versionen und Abhängigkeiten, soweit die Mods sie angeben. Ob Mods im Spiel zusammenpassen, zeigt erst das Spielen.")} />;
  }
  return (
    <div className="dc-issues">
      {LEVELS.map((l) => {
        const list = issues.filter((i) => i.level === l.id);
        if (!list.length) return null;
        return (
          <section key={l.id}>
            <h2>
              <span className={`dc-level is-${l.id}`}>{list.length}</span> {l.title} <small>{l.hint}</small>
            </h2>
            <ul>
              {list.map((i, n) => (
                <li key={n}>
                  <b>{i.title}</b>
                  <p>{i.text}</p>
                  <div className="dc-issues__files">
                    {i.files.slice(0, 12).map((f) => {
                      const m = mods.find((y) => y.file === f);
                      return (
                        <span key={f} className="dc-chip">
                          {f}
                          {canToggle && m?.enabled && l.id !== "missing" && (
                            <button disabled={locked} onClick={() => void run(() => api.modsToggle(id, [f], false), t("{name} ist ausgeschaltet", { name: nameOf(m) }))}>
                              {t("Ausschalten")}
                            </button>
                          )}
                        </span>
                      );
                    })}
                    {i.files.length > 12 && <span className="dc-chip">{t("und {n} weitere", { n: i.files.length - 12 })}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Seiten, auf denen es Mods gibt – öffnet den Browser */
export function SiteLinks({ links }: { links: { name: string; url: string }[] }) {
  return (
    <div className="dc-row-gap">
      {links.map((l) => (
        <Button key={l.url} variant="secondary" icon={<ExternalLink />} onClick={() => void api.modsOpenUrl(l.url).catch((e) => toast.error(errorText(e)))}>
          {l.name}
        </Button>
      ))}
    </div>
  );
}

