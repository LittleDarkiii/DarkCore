// Wunschliste: Notizen, Prioritäten, Preise, Erscheinungsdatum, Shop-Links. Bleibt nur auf diesem PC.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Compass, ExternalLink, Heart, SearchX, ShoppingBag, X } from "lucide-react";
import { Button, EmptyState } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText, formatDate } from "../../lib/format";
import { useCatalog } from "../../lib/store/catalog";
import { toast } from "../../lib/store/toasts";
import type { CatalogEntry } from "../../lib/types";
import { t } from "../../lib/i18n";
import { fromEntry, isUpcoming, matches, NO_FILTERS, sortItems, tagsIn, yearsIn, type Filters, type SortKey } from "./filter";
import { FilterBar } from "./FilterBar";
import { Cover, Price, releaseLabel, Reviews, stamp } from "./facts";

export const PRIORITY: [number, string][] = [
  [1, t("Muss ich haben")],
  [2, t("Interessant")],
  [3, t("Irgendwann")],
];

export function WishlistTab() {
  const { entries, tags, loaded } = useCatalog();
  const [, setParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("relevance");

  const all = useMemo(
    () =>
      entries
        .filter((e) => e.wish)
        .sort((a, b) => a.wish!.priority - b.wish!.priority || b.wish!.addedAt.localeCompare(a.wish!.addedAt))
        .map(fromEntry),
    [entries],
  );
  const shown = useMemo(() => sortItems(all.filter((i) => matches(i, filters)), sort), [all, filters, sort]);

  if (loaded && all.length === 0) {
    return (
      <EmptyState
        icon={<Heart />}
        title={t("Deine Wunschliste ist leer")}
        text={t("Klicke bei einem Spiel auf das Herz. DARKCORE sagt dir Bescheid, wenn es erscheint oder günstiger wird.")}
        action={
          <Button icon={<Compass />} onClick={() => setParams({})}>
            {t("Spiele entdecken")}
          </Button>
        }
      />
    );
  }
  return (
    <>
      <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} tags={tagsIn(all, tags)} years={yearsIn(all)} without={["own", "installed"]} relevance={t("Wichtigste zuerst")}>
        <p className="dc-discover__why">{t("Ohne andere Sortierung stehen die wichtigsten Wünsche oben. Die Liste bleibt auf deinem PC.")}</p>
      </FilterBar>
      {shown.length ? (
        <ul className="dc-wishes">
          {shown.map((i) => (
            <Wish key={i.key} entry={i.entry!} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<SearchX />} title={t("Keine Treffer")} text={t("Kein Spiel passt zu deiner Suche oder deinen Filtern.")} />
      )}
    </>
  );
}

function Wish({ entry: e }: { entry: CatalogEntry }) {
  const change = useCatalog((s) => s.change);
  const g = e.store;
  const steam = g?.appId ?? e.storeIds.steam;

  async function bought() {
    if (await change(e, { type: "owned", on: true })) {
      await change(e, { type: "wish", on: false });
      toast.success(t("{name} steht jetzt in deiner Sammlung. Sobald du es installierst, erkennt DARKCORE das selbst.", { name: e.name }));
    }
  }

  return (
    <li className="dc-wish">
      <Link to={`/discover/game/c${e.id}`} className="dc-wish__cover" aria-label={e.name}>
        <Cover name={e.name} entry={e} urls={[g?.cover, g?.header]} />
      </Link>
      <div>
        <Link to={`/discover/game/c${e.id}`} className="dc-wish__name">
          {e.name}
        </Link>
        <p className="dc-wish__facts">
          {g && (
            <>
              <Price game={g} />
              <span className={isUpcoming(g) ? "dc-wish__soon" : undefined}>{isUpcoming(g) ? t("Kommt: {date}", { date: releaseLabel(g) }) : releaseLabel(g)}</span>
              <Reviews game={g} />
            </>
          )}
          <span>{t("Gemerkt am {date}", { date: formatDate(e.wish!.addedAt) })}</span>
          {g?.price && <span title={t("Zu diesem Zeitpunkt hat Steam den Preis genannt")}>{t("Preis vom {time}", { time: stamp(g.fetchedAt) })}</span>}
        </p>
        <Note entry={e} />
      </div>
      <div className="dc-wish__side">
        <select className="dc-input" aria-label={t("Priorität")} value={e.wish!.priority} onChange={(ev) => void change(e, { type: "wishDetails", priority: Number(ev.target.value), note: e.wish!.note })}>
          {PRIORITY.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        <div className="dc-wish__actions">
          {steam && (
            <Button size="sm" variant="secondary" icon={<ExternalLink />} onClick={() => void api.discoverOpen(`https://store.steampowered.com/app/${steam}/`).catch((err) => toast.error(errorText(err)))}>
              Steam
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={<ShoppingBag />} onClick={() => void bought()}>
            {t("Gekauft")}
          </Button>
          <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Von der Wunschliste nehmen")} aria-label={t("Von der Wunschliste nehmen")} onClick={() => void change(e, { type: "wish", on: false })}>
            <X />
          </button>
        </div>
      </div>
    </li>
  );
}

/** Notiz: speichert beim Verlassen des Feldes */
export function Note({ entry: e }: { entry: CatalogEntry }) {
  const change = useCatalog((s) => s.change);
  const saved = e.wish?.note ?? "";
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved]);
  const save = () => text.trim() !== saved && void change(e, { type: "wishDetails", priority: e.wish!.priority, note: text.trim() });
  return <input className="dc-input dc-wish__note" placeholder={t("Notiz, z. B. „auf Angebot warten“")} aria-label={t("Notiz")} value={text} maxLength={1000} onChange={(ev) => setText(ev.target.value)} onBlur={save} onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()} />;
}
