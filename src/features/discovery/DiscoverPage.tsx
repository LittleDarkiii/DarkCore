// Game Discovery: neue Spiele entdecken, persönliche Empfehlungen, ganzer Shop, Wunschliste und Sammlung.
import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Compass, Heart, Library, Search, Sparkles } from "lucide-react";
import { PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { useCatalog } from "../../lib/store/catalog";
import { t, tp } from "../../lib/i18n";
import { BrowseTab } from "./BrowseTab";
import { CollectionTab } from "./CollectionTab";
import { DiscoverTab, ForYouTab } from "./Shelves";
import { WishlistTab } from "./WishlistTab";
import "../games/games.css";
import "../projects/projects.css";
import "./discovery.css";

const TABS = [
  { id: "discover", label: t("Entdecken"), icon: Compass },
  { id: "foryou", label: t("Für dich"), icon: Sparkles },
  { id: "browse", label: t("Alle Spiele"), icon: Search },
  { id: "wishlist", label: t("Wunschliste"), icon: Heart },
  { id: "collection", label: t("Sammlung"), icon: Library },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Einmal pro Programmstart: Spielen ohne Shop-Angaben Genres, Entwickler usw. nachtragen */
let enriched = false;

export function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const tab: TabId = TABS.find((x) => x.id === params.get("tab"))?.id ?? "discover";
  const { entries, load, loadTags } = useCatalog();

  useEffect(() => {
    void load().then(async () => {
      void loadTags();
      if (enriched || !isTauri()) return;
      enriched = true;
      try {
        if (await api.catalogEnrich()) await load();
      } catch {
        enriched = false; // ohne Internet beim nächsten Öffnen noch einmal
      }
    });
  }, [load, loadTags]);

  const wishes = useMemo(() => entries.filter((e) => e.wish).length, [entries]);
  const owned = useMemo(() => entries.filter((e) => e.owned).length, [entries]);

  return (
    <>
      <PageHeader
        eyebrow={t("Bibliothek")}
        title="Game Discovery"
        description={
          owned
            ? tp(owned, "Neue Spiele, passend zu {n} Spiel in deiner Sammlung.", "Neue Spiele, passend zu {n} Spielen in deiner Sammlung.")
            : t("Neue Spiele entdecken, merken und vergleichen.")
        }
      />
      <div className="dc-segmented dc-games__views" role="tablist" aria-label={t("Ansicht")}>
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? "is-active" : undefined} onClick={() => setParams(x.id === "discover" ? {} : { tab: x.id }, { replace: true })}>
            <x.icon /> {x.label}
            {x.id === "wishlist" && wishes > 0 && <em className="dc-tabcount">{wishes}</em>}
          </button>
        ))}
      </div>
      {tab === "discover" && <DiscoverTab />}
      {tab === "foryou" && <ForYouTab />}
      {tab === "browse" && <BrowseTab />}
      {tab === "wishlist" && <WishlistTab />}
      {tab === "collection" && <CollectionTab />}
    </>
  );
}
