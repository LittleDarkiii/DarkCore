// My Games – die Spielebibliothek mit Suche, Filtern und Sortierung.
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Gamepad2, LayoutGrid, ListTodo, Loader2, Plus, Radar, Search, SearchX, Star, Tags, Wand2, X } from "lucide-react";
import { Button, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { Game } from "../../lib/types";
import { matchesCategories, toggleCategory } from "./filter";
import { BacklogBoard } from "./BacklogBoard";
import { FoundGames } from "./FoundGames";
import { useScan } from "../../lib/store/scan";
import { libraryGames, variantCounts } from "./variants";
import { GameCard } from "./GameCard";
import { GameFormDialog } from "./GameFormDialog";
import { ScanGamesDialog } from "./ScanGamesDialog";
import "./games.css";
import { t, tp } from "../../lib/i18n";

type SortKey = "name" | "recent" | "added";

const SORTERS: Record<SortKey, (a: Game, b: Game) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }),
  recent: (a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
  added: (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
};

export function GamesPage() {
  const { games, loaded, error } = useGames();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "backlog" ? "backlog" : params.get("view") === "found" ? "found" : "library";
  const setView = (v: "library" | "backlog" | "found") => setParams(v === "library" ? {} : { view: v }, { replace: true });
  const waiting = useScan((s) => s.status?.waiting ?? 0);
  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [cats, setCats] = useState<string[]>([]);
  const [matchAll, setMatchAll] = useState(false);
  const [sort, setSort] = useState<SortKey>("name");
  const [adding, setAdding] = useState(false);
  const [fillingCovers, setFillingCovers] = useState(false);
  const [scanning, setScanning] = useState(false);
  const reload = useGames((s) => s.load);
  const withoutCover = games.filter((g) => !g.coverFile).length;

  /** Lädt automatisch Cover für alle Spiele ohne Bild und meldet das Ergebnis. */
  async function fillCovers() {
    setFillingCovers(true);
    try {
      const report = await api.autoFillCovers();
      await reload();
      if (report.updated) {
        toast.success(t("{updated} Cover geladen", { updated: report.updated }));
      }
      if (report.notFound.length) {
        toast.info(t("Kein eindeutiges Cover gefunden: {value} – bitte über „Bearbeiten“ auswählen.", { value: report.notFound.join(", ") }));
      }
      if (report.failed.length) {
        toast.error(t("Fehler beim Laden: {value}", { value: report.failed.join(", ") }));
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setFillingCovers(false);
    }
  }

  const categories = useMemo(
    () => [...new Set(games.flatMap((g) => g.categories))].sort((a, b) => a.localeCompare(b, "de")),
    [games],
  );

  const counts = useMemo(() => variantCounts(games), [games]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Varianten (z. B. Minecraft-Modpacks) erscheinen nicht einzeln, sondern über ihr übergeordnetes Spiel
    return libraryGames(
      games,
      (g) =>
        (!onlyFavorites || g.favorite) &&
        matchesCategories(g, cats, matchAll) &&
        (!q || g.name.toLowerCase().includes(q) || g.categories.some((c) => c.toLowerCase().includes(q))),
    ).sort(SORTERS[sort]);
  }, [games, query, onlyFavorites, cats, matchAll, sort]);

  const filtersActive = Boolean(query || onlyFavorites || cats.length);
  const resetFilters = () => {
    setQuery("");
    setOnlyFavorites(false);
    setCats([]);
  };

  return (
    <>
      <PageHeader
        eyebrow={t("Bibliothek")}
        title={t("My Games")}
        description={
          games.length
            ? tp(games.length, "{n} Spiel in deiner Bibliothek", "{n} Spiele in deiner Bibliothek")
            : t("Deine komplette Spielebibliothek an einem Ort.")
        }
        actions={
          <>
            {withoutCover > 0 && (
              <Button
                variant="secondary"
                icon={fillingCovers ? <Loader2 className="dc-spin" /> : <Wand2 />}
                disabled={fillingCovers}
                title={t("Sucht über Steam (lokal und online) und SteamGridDB (Cover-Dienst) Cover für alle Spiele ohne Bild. Übertragen werden nur Spielnamen.")}
                onClick={() => void fillCovers()}
              >
                {fillingCovers ? t("Suche Cover …") : t("Cover laden ({withoutCover})", { withoutCover })}
              </Button>
            )}
            <Button variant="secondary" icon={<Radar />} onClick={() => setScanning(true)}>
              {t("Spiele suchen")}</Button>
            <Button icon={<Plus />} onClick={() => setAdding(true)}>
              {t("Spiel hinzufügen")}</Button>
          </>
        }
      />

      {error && <p className="dc-games__error">{t("Bibliothek konnte nicht geladen werden: {error}", { error })}</p>}

      {loaded && games.length === 0 && view !== "found" ? (
        <div className="dc-games__empty">
          <EmptyState
            icon={<Gamepad2 />}
            title={t("Deine Bibliothek ist noch leer")}
            text={t("Lass DARKCORE deine installierten Spiele von Steam, Epic und Riot finden – oder füge ein Spiel über seine EXE-Datei hinzu.")}
            action={
              <div className="dc-row-gap">
                <Button icon={<Radar />} onClick={() => setScanning(true)}>
                  {t("Spiele suchen")}</Button>
                <Button variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>
                  {t("Manuell hinzufügen")}</Button>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="dc-segmented dc-games__views" role="tablist" aria-label={t("Ansicht")}>
            <button role="tab" aria-selected={view === "library"} className={view === "library" ? "is-active" : undefined} onClick={() => setView("library")}>
              <LayoutGrid /> {t("Bibliothek")}
            </button>
            <button role="tab" aria-selected={view === "backlog"} className={view === "backlog" ? "is-active" : undefined} onClick={() => setView("backlog")}>
              <ListTodo /> {t("Backlog")}
            </button>
            {(waiting > 0 || view === "found") && (
              <button role="tab" aria-selected={view === "found"} className={view === "found" ? "is-active" : undefined} onClick={() => setView("found")}>
                <Radar /> {t("Neue Entdeckungen")}{waiting > 0 && ` (${waiting})`}
              </button>
            )}
          </div>

          {view === "found" ? (
            <FoundGames />
          ) : view === "backlog" ? (
            <BacklogBoard games={games} />
          ) : (
          <>
          <div className="dc-toolbar">
            <div className="dc-search">
              <Search />
              <input
                className="dc-input"
                placeholder={t("Spiele oder Kategorien suchen …")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <button
              className={onlyFavorites ? "dc-filterbtn is-on" : "dc-filterbtn"}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star />
              {t("Favoriten")}</button>

            <select
              className="dc-input dc-toolbar__select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
            >
              <option value="name">{t("Name A–Z")}</option>
              <option value="recent">{t("Zuletzt gespielt")}</option>
              <option value="added">{t("Zuletzt hinzugefügt")}</option>
            </select>
          </div>

          {categories.length > 0 && (
            <div className="dc-catfilter" role="group" aria-label={t("Kategorien")}>
              <span className="dc-catfilter__label">
                <Tags /> {t("Kategorien")}</span>
              {categories.map((c) => {
                const on = cats.includes(c);
                return (
                  <button key={c} className={on ? "dc-catchip is-on" : "dc-catchip"} aria-pressed={on} onClick={() => setCats((s) => toggleCategory(s, c))}>
                    {on && <Check />}
                    {c}
                  </button>
                );
              })}
              {cats.length > 0 && (
                <>
                  {cats.length > 1 && (
                    <span className="dc-catfilter__mode">
                      <Toggle checked={matchAll} onChange={setMatchAll} label={matchAll ? t("Alle gewählten") : t("Mindestens eine")} />
                    </span>
                  )}
                  <button className="dc-catfilter__clear" onClick={() => setCats([])}>
                    <X /> {t("Auswahl aufheben")}</button>
                </>
              )}
            </div>
          )}

          {visible.length ? (
            <div className="dc-gamegrid">
              {visible.map((g) => (
                <GameCard key={g.id} game={g} variants={counts.get(g.id) ?? 0} />
              ))}
            </div>
          ) : (
            filtersActive && (
              <EmptyState
                icon={<SearchX />}
                title={t("Keine Treffer")}
                text={t("Kein Spiel passt zu deiner Suche oder deinen Filtern.")}
                action={
                  <Button size="sm" variant="secondary" onClick={resetFilters}>
                    {t("Filter zurücksetzen")}</Button>
                }
              />
            )
          )}
          </>
          )}
        </>
      )}

      <GameFormDialog open={adding} onClose={() => setAdding(false)} />
      <ScanGamesDialog open={scanning} onClose={() => setScanning(false)} />
    </>
  );
}
