// Updates und Suche: Modrinth für Minecraft, für alles andere die Seiten der Anbieter im Browser.
import { useEffect, useState } from "react";
import { ChevronDown, Download, ExternalLink, Loader2, RefreshCw, Search, SearchX } from "lucide-react";
import { Button, EmptyState } from "../../components/ui";
import { api, artUrl } from "../../lib/api";
import { errorText, formatDate } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ModHit, ModItem, ModPreview, ModTarget, ModUpdates } from "../../lib/types";
import { LOCALE, t, tp } from "../../lib/i18n";
import { SiteLinks } from "./GameMods";
import { loaderName, usesModrinth } from "./list";

export type Work = <T>(job: () => Promise<T>) => Promise<T | null>;
interface Props {
  target: ModTarget;
  locked: boolean;
  work: Work;
  onPreview: (p: ModPreview) => void;
}

const openPage = (url: string) => void api.modsOpenUrl(url).catch((e) => toast.error(errorText(e)));

export function Updates({ target: x, locked, work, onPreview }: Props) {
  const [data, setData] = useState<ModUpdates | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [showUnknown, setShowUnknown] = useState(false);

  if (!usesModrinth(x)) {
    return (
      <EmptyState
        icon={<RefreshCw />}
        title={t("Keine verlässliche Quelle für Updates")}
        text={
          x.adapter === "farming"
            ? t("GIANTS bietet für den ModHub keine Schnittstelle an. Updates aus dem ModHub lädst du im Spiel oder auf der Webseite. Neuere Dateien kannst du hier installieren, DARKCORE erkennt sie als Update.")
            : t("Für diese Mods gibt es keine Schnittstelle, über die DARKCORE sicher prüfen kann, ob es etwas Neueres gibt. Neuere Dateien kannst du hier installieren, DARKCORE erkennt sie als Update.")
        }
        action={<SiteLinks links={x.links} />}
      />
    );
  }

  async function check() {
    const r = await work(() => api.modsUpdates(x.key));
    if (!r) return;
    setData(r);
    setChosen(new Set(r.updates.map((u) => u.file)));
  }
  async function prepare() {
    const wanted = data!.updates.filter((u) => chosen.has(u.file)).map((u) => ({ projectId: u.projectId, versionId: u.versionId }));
    const p = await work(() => api.modsFetch(x.key, wanted));
    if (p) onPreview(p);
  }

  return (
    <>
      <div className="dc-toolbar">
        <Button variant={data ? "secondary" : "primary"} icon={locked ? <Loader2 className="dc-spin" /> : <RefreshCw />} disabled={locked} onClick={() => void check()}>
          {t("Nach Updates suchen")}
        </Button>
        {data && data.updates.length > 0 && (
          <Button icon={<Download />} disabled={locked || !chosen.size} onClick={() => void prepare()}>
            {tp(chosen.size, "{n} Update laden", "{n} Updates laden")}
          </Button>
        )}
        <p className="dc-discover__why">{t("DARKCORE schickt Modrinth nur Prüfsummen der Dateien, die Minecraft-Version und den Mod-Loader. Nach dem Laden siehst du noch einmal alles, bevor etwas ersetzt wird.")}</p>
      </div>
      {data && (
        <p className="dc-discover__count">
          {t("{n} Mods kennt Modrinth", { n: data.checked })}
          {data.unknown.length > 0 && (
            <>
              {" · "}
              <button className="dc-linkbtn" aria-expanded={showUnknown} onClick={() => setShowUnknown((v) => !v)}>
                {t("dort nicht bekannt: {n}", { n: data.unknown.length })}
              </button>
            </>
          )}
        </p>
      )}
      {data && showUnknown && <p className="dc-modnote">{data.unknown.join(", ")}</p>}
      {data && data.updates.length === 0 && <EmptyState icon={<RefreshCw />} title={t("Alles aktuell")} text={t("Für die Mods, die Modrinth kennt, gibt es nichts Neueres, das zu deiner Minecraft-Version passt.")} />}
      {data && data.updates.length > 0 && (
        <ul className="dc-updates">
          {data.updates.map((u) => (
            <li key={u.file}>
              <div className="dc-updates__row">
                <input
                  type="checkbox"
                  aria-label={t("{name} auswählen", { name: u.name })}
                  checked={chosen.has(u.file)}
                  onChange={() =>
                    setChosen((s) => {
                      const next = new Set(s);
                      if (!next.delete(u.file)) next.add(u.file);
                      return next;
                    })
                  }
                />
                <b>{u.name}</b>
                <span>
                  {u.current || "?"} → <strong>{u.available}</strong> {u.kind !== "release" && <em className="dc-chip">{u.kind}</em>}
                </span>
                <small>{formatDate(u.published)}</small>
                <button className="dc-iconbtn" title={t("Seite öffnen")} aria-label={t("Seite öffnen")} onClick={() => openPage(u.url)}>
                  <ExternalLink />
                </button>
                <button className="dc-iconbtn" title={t("Was ist neu?")} aria-label={t("Was ist neu?")} aria-expanded={open === u.file} onClick={() => setOpen(open === u.file ? null : u.file)}>
                  <ChevronDown />
                </button>
              </div>
              {open === u.file && <pre>{u.changelog.trim() || t("Der Autor hat nichts dazu geschrieben.")}</pre>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function FindMods({ target: x, mods, locked, work, onPreview, start = "" }: Props & { mods: ModItem[]; start?: string }) {
  const [term, setTerm] = useState(start);
  const [hits, setHits] = useState<ModHit[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const on = usesModrinth(x);

  useEffect(() => {
    if (!on) return;
    let gone = false;
    const id = window.setTimeout(
      async () => {
        setLoading(true);
        setError(null);
        try {
          const r = await api.modsSearch(x.key, term.trim(), page);
          if (gone) return;
          setHits((old) => (page ? [...(old ?? []), ...r.items.filter((i) => !old?.some((o) => o.projectId === i.projectId))] : r.items));
          setTotal(r.total);
        } catch (e) {
          if (!gone) setError(errorText(e));
        } finally {
          if (!gone) setLoading(false);
        }
      },
      page ? 0 : 400,
    );
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [on, x.key, term, page]);

  if (!on) {
    return (
      <EmptyState
        icon={<Search />}
        title={t("Mods auf den Seiten der Anbieter")}
        text={
          x.links.length
            ? t("Für dieses Spiel gibt es keine freie Schnittstelle zum Suchen und Laden. Lade die Mods auf der Seite des Anbieters und wähle sie danach oben über „Mods installieren“ aus.")
            : t("DARKCORE kennt für dieses Spiel keine Mod-Seite. Geladene Mods wählst du oben über „Mods installieren“ aus.")
        }
        action={<SiteLinks links={x.links} />}
      />
    );
  }

  const known = new Set(mods.map((m) => m.projectId).filter(Boolean));
  async function get(h: ModHit) {
    const p = await work(() => api.modsFetch(x.key, [{ projectId: h.projectId, versionId: null }]));
    if (p) onPreview(p);
  }

  return (
    <>
      <div className="dc-toolbar">
        <div className="dc-search">
          <Search />
          <input
            className="dc-input"
            autoFocus
            placeholder={t("Auf Modrinth suchen …")}
            value={term}
            maxLength={100}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <p className="dc-discover__why">
          {t("Zeigt nur Mods für {loader} und Minecraft {version}. Benötigte Mods lädt DARKCORE mit.", { loader: loaderName(x.loader)!, version: x.gameVersion! })}{" "}
          {x.links
            .filter((l) => !l.url.includes("modrinth"))
            .map((l) => (
              <button key={l.url} className="dc-linkbtn" onClick={() => openPage(l.url)}>
                <ExternalLink size={13} /> {l.name}
              </button>
            ))}
        </p>
      </div>
      {error ? (
        <EmptyState icon={<SearchX />} title={t("Suche fehlgeschlagen")} text={error} />
      ) : !hits ? (
        <p className="dc-gd__loading">
          <Loader2 className="dc-spin" /> {t("Sucht …")}
        </p>
      ) : hits.length === 0 ? (
        <EmptyState icon={<SearchX />} title={t("Keine Treffer")} text={t("Für deine Minecraft-Version und deinen Mod-Loader gibt es dazu nichts.")} />
      ) : (
        <>
          <ul className="dc-hits">
            {hits.map((h) => (
              <li key={h.projectId}>
                {h.icon ? <img src={artUrl(h.icon)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : <i />}
                <div>
                  <b>{h.name}</b>
                  <p>{h.description}</p>
                  <small>{t("{author} · {n} Downloads", { author: h.author, n: h.downloads.toLocaleString(LOCALE) })}</small>
                </div>
                <button className="dc-iconbtn" title={t("Seite öffnen")} aria-label={t("Seite öffnen")} onClick={() => openPage(h.url)}>
                  <ExternalLink />
                </button>
                <Button size="sm" variant={h.installed || known.has(h.projectId) ? "secondary" : "primary"} icon={<Download />} disabled={locked} onClick={() => void get(h)}>
                  {h.installed || known.has(h.projectId) ? t("Noch einmal laden") : t("Laden")}
                </Button>
              </li>
            ))}
          </ul>
          {hits.length < total && (
            <div className="dc-discover__more">
              <Button variant="secondary" disabled={loading} icon={loading ? <Loader2 className="dc-spin" /> : undefined} onClick={() => setPage((p) => p + 1)}>
                {t("Mehr laden")}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
