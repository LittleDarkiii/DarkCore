// Sammlung: alles, was dir gehört – installiert oder nicht. Grundlage ist die vorhandene Bibliothek.
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Library, Search, SearchX } from "lucide-react";
import { Button, EmptyState } from "../../components/ui";
import { useCatalog } from "../../lib/store/catalog";
import { useGames } from "../../lib/store/games";
import type { CatalogEntry } from "../../lib/types";
import { t } from "../../lib/i18n";
import { fromEntry, matches, NO_FILTERS, sortItems, tagsIn, yearsIn, type Filters, type SortKey } from "./filter";
import { FilterBar } from "./FilterBar";
import { GameTile } from "./GameTile";

type View = "all" | "installed" | "notInstalled" | "recent" | "never" | "favorites" | "manual";

const VIEWS: [View, string][] = [
  ["all", t("Alle")],
  ["installed", t("Installiert")],
  ["notInstalled", t("Nicht installiert")],
  ["recent", t("Zuletzt gespielt")],
  ["never", t("Noch nie gespielt")],
  ["favorites", t("Favoriten")],
  ["manual", t("Von Hand hinzugefügt")],
];

export function CollectionTab() {
  const navigate = useNavigate();
  const { entries, tags, loaded } = useCatalog();
  const games = useGames((s) => s.games);
  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("name");

  const lists = useMemo(() => {
    const manual = new Set(games.filter((g) => g.source === "manual").map((g) => g.id));
    const owned = entries.filter((e) => e.owned);
    const pick: Record<View, (e: CatalogEntry) => boolean> = {
      all: () => true,
      installed: (e) => e.installed,
      notInstalled: (e) => !e.installed,
      recent: (e) => e.lastPlayedAt != null,
      never: (e) => e.lastPlayedAt == null && e.playtimeSecs === 0,
      favorites: (e) => e.favorite,
      manual: (e) => e.gameIds.length === 0 || e.gameIds.some((id) => manual.has(id)),
    };
    return Object.fromEntries(VIEWS.map(([v]) => [v, owned.filter(pick[v])])) as Record<View, CatalogEntry[]>;
  }, [entries, games]);

  const all = useMemo(() => {
    const list = view === "recent" ? [...lists.recent].sort((a, b) => b.lastPlayedAt!.localeCompare(a.lastPlayedAt!)) : lists[view];
    return list.map(fromEntry);
  }, [lists, view]);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => sortItems(all.filter((i) => (!q || i.name.toLowerCase().includes(q)) && matches(i, filters)), view === "recent" ? "relevance" : sort), [all, q, filters, sort, view]);

  if (loaded && lists.all.length === 0) {
    return <EmptyState icon={<Library />} title={t("Deine Sammlung ist noch leer")} text={t("Hier erscheinen die Spiele aus deiner Bibliothek und alle, die du als gekauft markierst.")} action={<Button onClick={() => navigate("/games")}>{t("Zur Bibliothek")}</Button>} />;
  }
  return (
    <>
      <div className="dc-chiprow" role="tablist" aria-label={t("Auswahl")}>
        {VIEWS.map(([v, label]) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? "dc-catchip is-on" : "dc-catchip"} onClick={() => setView(v)}>
            {label} <small>{lists[v].length}</small>
          </button>
        ))}
      </div>
      <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} sorts={["name", "date", "popular"]} tags={tagsIn(all, tags)} years={yearsIn(all)} without={["own", "installed", "price"]}>
        <div className="dc-search">
          <Search />
          <input className="dc-input" placeholder={t("In deiner Sammlung suchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </FilterBar>
      {shown.length ? (
        <div className="dc-gamegrid">
          {shown.map((i) => (
            <GameTile key={i.key} item={i} />
          ))}
        </div>
      ) : (
        <EmptyState icon={<SearchX />} title={t("Keine Treffer")} text={t("Kein Spiel passt zu deiner Suche oder deinen Filtern.")} />
      )}
    </>
  );
}
