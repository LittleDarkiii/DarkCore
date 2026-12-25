// Filter und Sortierung für die Listen in Game Discovery.
import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { t } from "../../lib/i18n";
import { activeCount, NO_FILTERS, type Filters, type SortKey } from "./filter";

interface Props {
  filters: Filters;
  onChange: (f: Filters) => void;
  sort: SortKey;
  onSort: (s: SortKey) => void;
  tags: { id: number; name: string }[];
  years: number[];
  /** Suchfeld oder weitere Knöpfe links */
  children?: ReactNode;
  /** Welche Sortierungen passen hier? */
  sorts?: SortKey[];
  /** Name der Standard-Sortierung, wenn „Passend“ hier nicht stimmt */
  relevance?: string;
  /** Filter, die hier immer gleich wären */
  without?: (keyof Filters)[];
}

export const SORT_LABEL: Record<SortKey, string> = {
  relevance: t("Passend"),
  name: t("Name A–Z"),
  date: t("Neueste zuerst"),
  price: t("Günstigste zuerst"),
  popular: t("Beliebteste zuerst"),
};

export function FilterBar({ filters: f, onChange, sort, onSort, tags, years, children, sorts = ["relevance", "popular", "date", "price", "name"], without = [], relevance = SORT_LABEL.relevance }: Props) {
  const [open, setOpen] = useState(false);
  const n = activeCount(f);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...f, [key]: value });
  const select = <K extends keyof Filters>(key: K, label: string, options: [Filters[K], string][]) =>
    !without.includes(key) && (
      <label className="dc-filters__item">
        <span>{label}</span>
        <select className="dc-input" value={String(f[key] ?? "")} onChange={(e) => set(key, options.find(([v]) => String(v ?? "") === e.target.value)?.[0] ?? NO_FILTERS[key])}>
          {options.map(([v, text]) => (
            <option key={String(v ?? "")} value={String(v ?? "")}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="dc-filters">
      <div className="dc-toolbar">
        {children}
        <button className={n ? "dc-filterbtn is-on" : "dc-filterbtn"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <SlidersHorizontal />
          {n ? t("{n} Filter aktiv", { n }) : t("Filter")}
          <ChevronDown className={open ? "is-open" : undefined} />
        </button>
        {n > 0 && (
          <button className="dc-filterbtn" onClick={() => onChange(NO_FILTERS)}>
            <X /> {t("Zurücksetzen")}
          </button>
        )}
        <select className="dc-input dc-toolbar__select" aria-label={t("Sortieren")} value={sort} onChange={(e) => onSort(e.target.value as SortKey)}>
          {sorts.map((s) => (
            <option key={s} value={s}>
              {s === "relevance" ? relevance : SORT_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {open && (
        <div className="dc-filters__panel">
          {select("tag", t("Genre"), [[null, t("Alle")], ...tags.map((g): [number, string] => [g.id, g.name])])}
          {select("year", t("Erschienen"), [[null, t("Alle Jahre")], ...years.map((y): [number, string] => [y, String(y)])])}
          {select("price", t("Preis"), [["", t("Alle")], ["free", t("Kostenlos")], ["sale", t("Im Angebot")], ["10", t("Bis {n}", { n: 10 })], ["20", t("Bis {n}", { n: 20 })], ["40", t("Bis {n}", { n: 40 })]])}
          {select("reviews", t("Bewertungen"), [[0, t("Alle")], [70, t("Ab {n} % positiv", { n: 70 })], [80, t("Ab {n} % positiv", { n: 80 })], [90, t("Ab {n} % positiv", { n: 90 })]])}
          {select("mode", t("Spielweise"), [["", t("Alle")], ["single", t("Einzelspieler")], ["multi", t("Mehrspieler")], ["coop", t("Koop")]])}
          {select("platform", t("Plattform"), [["", t("Alle")], ["windows", "Windows"], ["mac", "macOS"], ["linux", "Linux"]])}
          {select("release", t("Stand"), [["", t("Alle")], ["released", t("Erschienen")], ["upcoming", t("Kommt noch")]])}
          {select("own", t("Besitz"), [["", t("Alle")], ["owned", t("Besitze ich")], ["notOwned", t("Besitze ich nicht")], ["wish", t("Auf der Wunschliste")]])}
          {select("installed", t("Installation"), [["", t("Alle")], ["yes", t("Installiert")], ["no", t("Nicht installiert")]])}
        </div>
      )}
    </div>
  );
}
