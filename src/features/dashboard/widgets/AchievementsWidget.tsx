import { Link } from "react-router-dom";
import { t } from "../../../lib/i18n";
import { useAchievements } from "../../../lib/store/achievements";
import { useSetting } from "../../../lib/store/settings";
import { RankLine } from "../../ranks/RankOverview";
import { AchievementBadge } from "../../achievements/AchievementBadge";
import { showcase, SHOWCASE_SETTING, visibleAchievements } from "../../achievements/achievements";
import { useSettings } from "../../../lib/store/settings";

/** Lieblings-Erfolge im Dashboard (auswählen auf der Seite „Erfolge“; ohne Auswahl die neuesten). */
export function AchievementsWidget() {
  const all = useAchievements((s) => s.list);
  const values = useSettings((s) => s.values);
  const raw = useSetting(SHOWCASE_SETTING);
  if (!all) return null;
  const list = visibleAchievements(all, values);
  const shown = showcase(list, raw);
  const done = list.filter((a) => a.unlockedAt).length;
  return (
    <Link to="/achievements" className="dc-achwidget" title={t("Zu den Erfolgen")}>
      <RankLine />
      {shown.length ? (
        <span className="dc-achwidget__row">
          {shown.map((a) => (
            <span key={a.id} title={a.description ?? undefined}>
              <AchievementBadge id={a.id} category={a.category} tier={a.tier} size={48} />
              <small>{a.name}</small>
            </span>
          ))}
        </span>
      ) : (
        <span className="dc-text-secondary">{t("Noch keine Erfolge – spiel ein Spiel aus deiner Bibliothek, DARKCORE zählt mit.")}</span>
      )}
      <span className="dc-achwidget__foot">
        <span className="dc-ach__bar" aria-hidden>
          <span style={{ width: `${(done / list.length) * 100}%` }} />
        </span>
        {t("{n} von {total} Erfolgen", { n: done, total: list.length })}
      </span>
    </Link>
  );
}
