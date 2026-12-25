// Karte in Game Discovery. Klick öffnet die Detailseite, beim Überfahren: Wunschliste und „Nicht interessiert“.
import { useNavigate } from "react-router-dom";
import { Check, EyeOff, Heart, HardDrive } from "lucide-react";
import { useCatalog } from "../../lib/store/catalog";
import { t } from "../../lib/i18n";
import { formatPlaytime } from "../../lib/format";
import type { Item } from "./filter";
import { isUpcoming } from "./filter";
import { Cover, Price, releaseLabel, Reviews } from "./facts";

export const detailPath = (i: Item): string => (i.entry ? `/discover/game/c${i.entry.id}` : `/discover/game/s${i.store?.appId}`);

export function GameTile({ item, canHide }: { item: Item; canHide?: boolean }) {
  const navigate = useNavigate();
  const change = useCatalog((s) => s.change);
  const { store, entry } = item;
  const target = entry ?? store;
  const wish = Boolean(entry?.wish);
  const open = () => navigate(detailPath(item));

  return (
    <article className="dc-gamecard dc-gtile" tabIndex={0} aria-label={item.name} onClick={open} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}>
      <div className="dc-gamecard__media">
        <Cover name={item.name} entry={entry} urls={[store?.cover, store?.header]} />
        <div className="dc-gtile__tools">
          {target && !entry?.owned && (
            <button
              className={wish ? "is-on" : undefined}
              title={wish ? t("Von der Wunschliste nehmen") : t("Auf die Wunschliste")}
              aria-label={wish ? t("Von der Wunschliste nehmen") : t("Auf die Wunschliste")}
              onClick={(e) => {
                e.stopPropagation();
                void change(target, { type: "wish", on: !wish });
              }}
            >
              <Heart />
            </button>
          )}
          {canHide && target && !wish && (
            <button
              title={t("Nicht interessiert")}
              aria-label={t("Nicht interessiert")}
              onClick={(e) => {
                e.stopPropagation();
                void change(target, { type: "hidden", on: true });
              }}
            >
              <EyeOff />
            </button>
          )}
        </div>
        {entry?.owned && (
          <span className="dc-gtile__state">
            {entry.installed ? <HardDrive /> : <Check />}
            {entry.installed ? t("Installiert") : t("In deinem Besitz")}
          </span>
        )}
      </div>
      <div className="dc-gamecard__info">
        <h3 title={item.name}>{item.name}</h3>
        <p className="dc-gtile__facts">
          {entry && entry.playtimeSecs > 0 ? (
            <span>{formatPlaytime(entry.playtimeSecs)}</span>
          ) : store ? (
            <>
              {entry?.owned ? null : <Price game={store} />}
              {isUpcoming(store) ? <span>{releaseLabel(store)}</span> : <Reviews game={store} />}
            </>
          ) : (
            <span>{entry?.owned ? t("Noch nie gespielt") : t("Keine Shop-Angaben")}</span>
          )}
        </p>
        {item.reason && (
          <p className="dc-gtile__reason" title={item.reason}>
            {item.reason}
          </p>
        )}
      </div>
    </article>
  );
}
