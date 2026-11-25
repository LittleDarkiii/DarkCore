// My Games – die Spielebibliothek mit Suche, Filtern und Sortierung.
import { useMemo, useState } from "react";
import { Check, Gamepad2, Loader2, Plus, Radar, Search, SearchX, Star, Tags, Wand2, X } from "lucide-react";
import { Button, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { Game } from "../../lib/types";
import { matchesCategories, toggleCategory } from "./filter";
import { GameCard } from "./GameCard";
import { GameFormDialog } from "./GameFormDialog";
import { ScanGamesDialog } from "./ScanGamesDialog";
import "./games.css";

type SortKey = "name" | "recent" | "added";

const SORTERS: Record<SortKey, (a: Game, b: Game) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }),
  recent: (a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
  added: (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
};

export function GamesPage() {
  const { games, loaded, error } = useGames();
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
        toast.success(`${report.updated} Cover geladen`);
      }
      if (report.notFound.length) {
        toast.info(`Kein eindeutiges Cover gefunden: ${report.notFound.join(", ")} – bitte über „Bearbeiten“ auswählen.`);
      }
      if (report.failed.length) {
        toast.error(`Fehler beim Laden: ${report.failed.join(", ")}`);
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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games
      .filter((g) => !onlyFavorites || g.favorite)
      .filter((g) => matchesCategories(g, cats, matchAll))
      .filter(
        (g) =>
          !q ||
          g.name.toLowerCase().includes(q) ||
          g.categories.some((c) => c.toLowerCase().includes(q)),
      )
      .sort(SORTERS[sort]);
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
        eyebrow="Bibliothek"
        title="My Games"
        description={
          games.length
            ? `${games.length} ${games.length === 1 ? "Spiel" : "Spiele"} in deiner Bibliothek`
            : "Deine komplette Spielebibliothek an einem Ort."
        }
        actions={
          <>
            {withoutCover > 0 && (
              <Button
                variant="secondary"
                icon={fillingCovers ? <Loader2 className="dc-spin" /> : <Wand2 />}
                disabled={fillingCovers}
                title="Sucht über Steam (lokal und online) und SteamGridDB (Cover-Dienst) Cover für alle Spiele ohne Bild. Übertragen werden nur Spielnamen."
                onClick={() => void fillCovers()}
              >
                {fillingCovers ? "Suche Cover …" : `Cover laden (${withoutCover})`}
              </Button>
            )}
            <Button variant="secondary" icon={<Radar />} onClick={() => setScanning(true)}>
              Spiele suchen
            </Button>
            <Button icon={<Plus />} onClick={() => setAdding(true)}>
              Spiel hinzufügen
            </Button>
          </>
        }
      />

      {error && <p className="dc-games__error">Bibliothek konnte nicht geladen werden: {error}</p>}

      {loaded && games.length === 0 ? (
        <div className="dc-games__empty">
          <EmptyState
            icon={<Gamepad2 />}
            title="Deine Bibliothek ist noch leer"
            text="Lass DARKCORE deine installierten Spiele von Steam, Epic und Riot finden – oder füge ein Spiel über seine EXE-Datei hinzu."
            action={
              <div className="dc-row-gap">
                <Button icon={<Radar />} onClick={() => setScanning(true)}>
                  Spiele suchen
                </Button>
                <Button variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>
                  Manuell hinzufügen
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="dc-toolbar">
            <div className="dc-search">
              <Search />
              <input
                className="dc-input"
                placeholder="Spiele oder Kategorien suchen …"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <button
              className={onlyFavorites ? "dc-filterbtn is-on" : "dc-filterbtn"}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star />
              Favoriten
            </button>

            <select
              className="dc-input dc-toolbar__select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
            >
              <option value="name">Name A–Z</option>
              <option value="recent">Zuletzt gespielt</option>
              <option value="added">Zuletzt hinzugefügt</option>
            </select>
          </div>

          {categories.length > 0 && (
            <div className="dc-catfilter" role="group" aria-label="Kategorien">
              <span className="dc-catfilter__label">
                <Tags /> Kategorien
              </span>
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
                      <Toggle checked={matchAll} onChange={setMatchAll} label={matchAll ? "Alle gewählten" : "Mindestens eine"} />
                    </span>
                  )}
                  <button className="dc-catfilter__clear" onClick={() => setCats([])}>
                    <X /> Auswahl aufheben
                  </button>
                </>
              )}
            </div>
          )}

          {visible.length ? (
            <div className="dc-gamegrid">
              {visible.map((g) => (
                <GameCard key={g.id} game={g} />
              ))}
            </div>
          ) : (
            filtersActive && (
              <EmptyState
                icon={<SearchX />}
                title="Keine Treffer"
                text="Kein Spiel passt zu deiner Suche oder deinen Filtern."
                action={
                  <Button size="sm" variant="secondary" onClick={resetFilters}>
                    Filter zurücksetzen
                  </Button>
                }
              />
            )
          )}
        </>
      )}

      <GameFormDialog open={adding} onClose={() => setAdding(false)} />
      <ScanGamesDialog open={scanning} onClose={() => setScanning(false)} />
    </>
  );
}
