// „Alle Spiele“: der ganze Shop, durchsuchbar und filterbar – auch Spiele, die man nicht hat.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, Search, SearchX, WifiOff } from "lucide-react";
import { Button, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { byAppId, useCatalog } from "../../lib/store/catalog";
import type { BrowseInput, StoreGame } from "../../lib/types";
import { LOCALE, t, tp } from "../../lib/i18n";
import { activeCount, fromStore, matches, NO_FILTERS, sortItems, yearsIn, type Filters, type SortKey } from "./filter";
import { FilterBar } from "./FilterBar";
import { stamp } from "./facts";
import { GameTile } from "./GameTile";

const SERVER_SORT: Record<SortKey, BrowseInput["sort"]> = { relevance: "popular", popular: "popular", date: "newest", name: "name", price: "popular" };

export function BrowseTab() {
  const [params, setParams] = useSearchParams();
  const entries = useCatalog((s) => s.entries);
  const names = useCatalog((s) => s.tags);
  const [text, setText] = useState(params.get("q") ?? "");
  const [term, setTerm] = useState(text.trim());
  const [filters, setFilters] = useState<Filters>(() => ({ ...NO_FILTERS, tag: Number(params.get("genre")) || null }));
  const [sort, setSort] = useState<SortKey>("relevance");
  const [items, setItems] = useState<StoreGame[]>([]);
  const [info, setInfo] = useState<{ total: number; more: boolean; at: number; page: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    const id = window.setTimeout(() => setTerm(text.trim()), 450);
    return () => window.clearTimeout(id);
  }, [text]);

  // Genre, Erscheinungsstand und Reihenfolge kennt der Shop selbst; alles andere filtert DARKCORE in den geladenen Spielen
  const status: BrowseInput["status"] = filters.release || "all";
  const serverSort = SERVER_SORT[sort];
  const tag = filters.tag;

  async function load(page: number) {
    if (!isTauri()) return;
    const mine = ++run.current;
    setBusy(true);
    setError(null);
    try {
      const r = await api.discoverBrowse({ term, tags: tag ? [tag] : [], status, sort: serverSort, page });
      if (mine !== run.current) return;
      setItems((old) => (page === 0 ? r.items : [...old, ...r.items.filter((g) => !old.some((o) => o.appId === g.appId))]));
      setInfo({ total: r.total, more: r.more, at: r.fetchedAt, page });
    } catch (e) {
      if (mine === run.current) setError(errorText(e));
    } finally {
      if (mine === run.current) setBusy(false);
    }
  }

  useEffect(() => {
    setItems([]);
    setInfo(null);
    void load(0);
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (term) next.set("q", term);
      else next.delete("q");
      if (tag) next.set("genre", String(tag));
      else next.delete("genre");
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, tag, status, serverSort]);

  const all = useMemo(() => {
    const known = byAppId(entries);
    return items.map((g) => fromStore(g, known));
  }, [items, entries]);
  const shown = useMemo(() => sortItems(all.filter((i) => matches(i, filters)), sort), [all, filters, sort]);
  const tags = useMemo(() => Object.entries(names).map(([id, name]) => ({ id: Number(id), name })).sort((a, b) => a.name.localeCompare(b.name, LOCALE)), [names]);
  // Filter, die nur in den geladenen Spielen greifen
  const localFilters = activeCount({ ...filters, tag: null, release: "" }) > 0;

  return (
    <>
      <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} tags={tags} years={yearsIn(all)}>
        <div className="dc-search">
          <Search />
          <input className="dc-input" autoFocus placeholder={t("Spiel im Shop suchen …")} value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
        </div>
      </FilterBar>

      {info && !error && (
        <p className="dc-discover__count">
          {tp(info.total, "{n} Spiel gefunden", "{n} Spiele gefunden")} · {t("Stand: {time}", { time: stamp(info.at) })}
          {(localFilters || sort === "price") && info.more && <> · {t("Dein Filter gilt für die {n} bisher geladenen Spiele", { n: items.length })}</>}
        </p>
      )}

      {error ? (
        <EmptyState
          icon={<WifiOff />}
          title={t("Shop nicht erreichbar")}
          text={error}
          action={
            <Button variant="secondary" onClick={() => void load(0)}>
              {t("Noch einmal")}
            </Button>
          }
        />
      ) : !info ? (
        <div className="dc-gamegrid">{Array.from({ length: 12 }, (_, i) => <div key={i} className="dc-skeleton" />)}</div>
      ) : (
        <>
          {shown.length ? (
            <div className="dc-gamegrid">
              {shown.map((i) => (
                <GameTile key={i.key} item={i} />
              ))}
            </div>
          ) : (
            <EmptyState icon={<SearchX />} title={t("Keine Treffer")} text={info.more ? t("In den bisher geladenen Spielen passt keins. Lade weitere oder lockere die Filter.") : t("Kein Spiel passt zu deiner Suche oder deinen Filtern.")} />
          )}
          {info.more && (
            <div className="dc-discover__more">
              <Button variant="secondary" disabled={busy} icon={busy ? <Loader2 className="dc-spin" /> : undefined} onClick={() => void load(info.page + 1)}>
                {t("Mehr laden")}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
