// „Entdecken“ und „Für dich“: Reihen mit Vorschlägen. Jede Reihe lädt für sich – fällt eine aus, bleiben die anderen.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Dices, Loader2, RotateCcw, Sparkles, WifiOff } from "lucide-react";
import { Button, EmptyState, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { byAppId, useCatalog } from "../../lib/store/catalog";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { DiscoverSection, SectionKind } from "../../lib/types";
import { t } from "../../lib/i18n";
import { fromStore, NO_FILTERS, matches, sortItems, tagsIn, yearsIn, type Filters, type Item, type SortKey } from "./filter";
import { FilterBar } from "./FilterBar";
import { stamp } from "./facts";
import { GameTile } from "./GameTile";

const HIDE_OWNED = "discovery.hideOwned";

function useSection(kind: SectionKind) {
  const [data, setData] = useState<DiscoverSection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!isTauri()) return setData({ items: [], about: "", fetchedAt: 0 });
    setBusy(true);
    setError(null);
    try {
      setData(await api.discoverSection(kind));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, [kind]);
  useEffect(() => void load(), [load]);
  return { data, error, busy, load };
}

/** Vorschläge als Karten – ausgeblendete verschwinden sofort, eigene auf Wunsch. */
function useItems(data: DiscoverSection | null, hideOwned: boolean): Item[] {
  const entries = useCatalog((s) => s.entries);
  return useMemo(() => {
    const known = byAppId(entries);
    return (data?.items ?? []).map((p) => fromStore(p.game, known, p.reason)).filter((i) => !i.entry?.hidden && !(hideOwned && i.entry?.owned));
  }, [data, entries, hideOwned]);
}

function Shelf({ kind, title, hint, hideOwned, action }: { kind: SectionKind; title: string | ((about: string) => string); hint: string; hideOwned: boolean; action?: (load: () => void, busy: boolean) => ReactNode }) {
  const { data, error, busy, load } = useSection(kind);
  const items = useItems(data, hideOwned);
  const row = useRef<HTMLDivElement>(null);
  const move = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.85, behavior: "smooth" });

  // Eine leere Reihe (z. B. „Ähnlich wie …“ ohne gespielte Spiele) braucht keinen Platz
  if (!error && data && items.length === 0) return null;
  const about = data?.about ?? "";

  return (
    <section className="dc-shelf">
      <header className="dc-shelf__head">
        <div>
          <h2>{typeof title === "string" ? title : title(about)}</h2>
          <p>{hint}</p>
        </div>
        <div className="dc-shelf__tools">
          {action?.(() => void load(), busy)}
          {items.length > 0 && (
            <>
              <button className="dc-iconbtn dc-iconbtn--boxed" aria-label={t("Zurück")} onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              <button className="dc-iconbtn dc-iconbtn--boxed" aria-label={t("Weiter")} onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      </header>
      {error ? (
        <div className="dc-shelf__error">
          <WifiOff /> <span>{error}</span>
          <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => void load()}>
            {t("Noch einmal")}
          </Button>
        </div>
      ) : (
        <div className="dc-shelf__row" ref={row}>
          {data ? items.map((i) => <GameTile key={i.key} item={i} canHide />) : Array.from({ length: 8 }, (_, i) => <div key={i} className="dc-skeleton" />)}
        </div>
      )}
    </section>
  );
}

export function DiscoverTab() {
  const [, setParams] = useSearchParams();
  const hideOwned = useSetting(HIDE_OWNED, "1") !== "0";
  const set = useSettings((s) => s.set);
  return (
    <>
      <div className="dc-discover__bar">
        <Toggle checked={hideOwned} onChange={(v) => void set(HIDE_OWNED, v ? "1" : "0")} label={t("Nur Spiele zeigen, die ich nicht habe")} />
      </div>
      <Shelf
        kind="forYou"
        title={t("Für dich empfohlen")}
        hint={t("Aus deinen Spielzeiten, Favoriten, Bewertungen und deiner Wunschliste")}
        hideOwned={hideOwned}
        action={() => (
          <Button size="sm" variant="ghost" icon={<Sparkles />} onClick={() => setParams({ tab: "foryou" })}>
            {t("Alle zeigen")}
          </Button>
        )}
      />
      <Shelf kind="popular" title={t("Gerade beliebt")} hint={t("Das spielen und kaufen gerade viele auf Steam")} hideOwned={hideOwned} />
      <Shelf kind="similar" title={(about) => (about ? t("Ähnlich wie {name}", { name: about }) : t("Ähnliche Spiele"))} hint={t("Weil du es viel spielst")} hideOwned={hideOwned} />
      <Shelf kind="new" title={t("Neu erschienen")} hint={t("Beliebte Neuerscheinungen")} hideOwned={hideOwned} />
      <Shelf kind="upcoming" title={t("Kommt bald")} hint={t("Auf diese Spiele warten gerade viele")} hideOwned={hideOwned} />
      <Shelf kind="newGenres" title={(about) => (about ? t("Mal etwas anderes: {name}", { name: about }) : t("Mal etwas anderes"))} hint={t("Gut bewertete Spiele aus Genres, die du kaum spielst")} hideOwned={hideOwned} />
      <Shelf
        kind="random"
        title={t("Zufallsfund")}
        hint={t("Ein Griff ins Regal")}
        hideOwned={hideOwned}
        action={(load, busy) => (
          <Button size="sm" variant="secondary" icon={busy ? <Loader2 className="dc-spin" /> : <Dices />} disabled={busy} onClick={load}>
            {t("Neu würfeln")}
          </Button>
        )}
      />
      <p className="dc-discover__source">{t("Angaben, Preise und Bewertungen stammen aus dem Steam-Shop. Spiele aus anderen Shops findest du über „Alle Spiele“, sofern es sie auch bei Steam gibt.")}</p>
    </>
  );
}

export function ForYouTab() {
  const { data, error, busy, load } = useSection("forYou");
  const items = useItems(data, true);
  const names = useCatalog((s) => s.tags);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("relevance");
  const shown = useMemo(() => sortItems(items.filter((i) => matches(i, filters)), sort), [items, filters, sort]);

  if (error) {
    return (
      <EmptyState
        icon={<WifiOff />}
        title={t("Empfehlungen konnten nicht geladen werden")}
        text={error}
        action={
          <Button variant="secondary" icon={<RotateCcw />} onClick={() => void load()}>
            {t("Noch einmal")}
          </Button>
        }
      />
    );
  }
  return (
    <>
      <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} tags={tagsIn(items, names)} years={yearsIn(items)} without={["own", "installed"]}>
        <p className="dc-discover__why">
          {t("DARKCORE vergleicht die Genres deiner Spiele mit denen im Shop. Die Berechnung läuft auf deinem PC.")}
          {data && data.fetchedAt > 0 && <> {t("Stand: {time}", { time: stamp(data.fetchedAt) })}</>}
        </p>
      </FilterBar>
      {!data || busy ? (
        <div className="dc-gamegrid">{Array.from({ length: 12 }, (_, i) => <div key={i} className="dc-skeleton" />)}</div>
      ) : shown.length ? (
        <div className="dc-gamegrid">
          {shown.map((i) => (
            <GameTile key={i.key} item={i} canHide />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Sparkles />}
          title={items.length ? t("Keine Treffer") : t("Noch keine Empfehlungen")}
          text={items.length ? t("Kein Spiel passt zu deiner Suche oder deinen Filtern.") : t("Spiele ein paar Runden, bewerte Spiele oder setze welche auf die Wunschliste. Dann weiß DARKCORE, was dir gefällt.")}
        />
      )}
      <Shelf kind="upcomingForYou" title={t("Kommt bald und passt zu dir")} hint={t("Angekündigte Spiele aus deinen Lieblingsgenres")} hideOwned />
    </>
  );
}
