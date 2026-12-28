// Rangübersicht: aktueller Rang, Weg zum nächsten, alle Ränge, Seltenheiten, Kernkammer und Verlauf.
import { useRef } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { ArrowRight, Gem, History, ShieldCheck, TrendingUp } from "lucide-react";
import { Button, Card, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { formatDate, formatDateTime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useAchievements } from "../../lib/store/achievements";
import { useRank, useShownRank } from "../../lib/store/rank";
import { useSetting } from "../../lib/store/settings";
import type { Achievement } from "../../lib/types";
import { AchievementBadge } from "../achievements/AchievementBadge";
import { TIER_LABEL, TIERS } from "../achievements/achievements";
import { GOAL_KEYS } from "../statistics/goals";
import { CoreChamber } from "./CoreChamber";
import { RankIcon } from "./RankIcon";
import { CORE_STEP, divisionOf, RANK_COLORS, rankLabel, rankOf, rankProgress, RANKS } from "./ranks";

const EGG_CLICKS = 10;
const EGG_MS = 5000;

export function RankOverview({ list }: { list: Achievement[] }) {
  const rank = useShownRank();
  const failed = useRank((s) => s.failed);
  const [params] = useSearchParams();
  const { key } = useLocation();
  // Auch Erfolge ausgeschalteter Module: Ihre Punkte zählen im Rang mit
  const done = useAchievements((s) => s.list?.filter((a) => a.unlockedAt).length ?? 0);
  // Mit einer Spielzeit-Grenze keine Anreize zum Weiterspielen zeigen
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  const clicks = useRef<number[]>([]);
  if (!rank)
    return failed ? (
      <EmptyState icon={<TrendingUp />} title={t("Der Rang konnte nicht geladen werden")} text={t("Deine Erfolge und Punkte sind davon nicht betroffen.")} action={<Button onClick={() => void useRank.getState().load()}>{t("Erneut versuchen")}</Button>} />
    ) : (
      <p className="dc-text-secondary">{t("Lädt …")}</p>
    );
  const { next, missing, percent } = rankProgress(rank);
  const name = rankOf(rank.step);
  const [light, mid, dark] = RANK_COLORS[name];
  const reached = (step: number) => rank.history.find((h) => h.step >= step)?.reachedAt ?? null;
  const reachedNow = rank.preview ? null : reached(rank.step);

  // Easter Egg: den eigenen Rang zehnmal schnell anklicken
  const poke = () => {
    const now = Date.now();
    clicks.current = [...clicks.current.filter((c) => now - c < EGG_MS), now];
    if (clicks.current.length < EGG_CLICKS) return;
    clicks.current = [];
    if (isTauri()) void api.recordUse("egg:core").then(() => useAchievements.getState().load()).catch(() => undefined);
  };

  return (
    <div className="dc-ach">
      <section className={rank.step >= CORE_STEP ? "dc-rankhero is-core" : "dc-rankhero"} style={{ "--rank-light": light, "--rank-mid": mid, "--rank-dark": dark } as React.CSSProperties}>
        <button type="button" className="dc-rankhero__icon" onClick={poke} aria-label={rankLabel(rank.step)}>
          <RankIcon step={rank.step} size={188} alive />
        </button>
        <div className="dc-rankhero__text">
          <span className="dc-eyebrow">
            {t("Dein Rang")} {rank.preview && <span className="dc-rankpreview">Demo-Vorschau</span>}
          </span>
          <h2>
            {name} {divisionOf(rank.step)}
          </h2>
          {next == null ? (
            <p>{t("Höher geht es nicht. Dein Rang bleibt für immer.")}</p>
          ) : limit ? (
            <p>{t("Ränge gehen nie verloren.")}</p>
          ) : (
            <>
              <span className="dc-ach__bar" role="progressbar" aria-label={t("Fortschritt zum nächsten Rang")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
                <span style={{ width: `${percent}%` }} />
              </span>
              <p className="dc-rankhero__next">
                <span>{t("Noch {n} RP bis {rank}", { n: missing, rank: rankLabel(next) })}</span>
                <RankIcon step={next} size={34} pips={false} />
              </p>
            </>
          )}
        </div>
        <dl className="dc-rankhero__facts">
          <div>
            <dt>{t("Rangpunkte")}</dt>
            <dd>{rank.rp} RP</dd>
          </div>
          <div>
            <dt>{t("Freigeschaltet")}</dt>
            <dd>{tp(done, "{n} Erfolg", "{n} Erfolge")}</dd>
          </div>
          <div>
            <dt>{t("Höchster Rang")}</dt>
            <dd>
              {rankLabel(rank.step)}
              {reachedNow && <small>{t("seit {date}", { date: formatDate(reachedNow) })}</small>}
            </dd>
          </div>
        </dl>
      </section>

      <Card title={t("Alle Ränge")} icon={<TrendingUp />}>
        <ol className="dc-ladder">
          {RANKS.map((r, i) => {
            const first = i * 3;
            const steps = first === CORE_STEP ? [CORE_STEP] : [first, first + 1, first + 2];
            const current = r === name;
            const has = rank.step >= first;
            const shown = current ? rank.step : has ? steps.at(-1)! : first;
            return (
              <li key={r} className={["dc-ladder__rank", current && "is-current", has && "is-reached", r === "CORE" && "is-core"].filter(Boolean).join(" ")} style={{ "--rank-light": RANK_COLORS[r][0], "--rank-mid": RANK_COLORS[r][1] } as React.CSSProperties} aria-current={current || undefined}>
                <RankIcon step={shown} size={76} locked={!has} />
                <b>{r}</b>
                <ul>
                  {steps.map((s) => (
                    <li key={s} className={s === rank.step ? "is-current" : rank.step > s ? "is-reached" : undefined}>
                      <span>{divisionOf(s) ?? "★"}</span>
                      {rank.steps[s]} RP
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </Card>

      <CoreChamber preview={rank.preview} awake={rank.step >= CORE_STEP} reachedAt={rank.step >= CORE_STEP ? reachedNow : null} focus={params.has("core") ? key : undefined} />

      <Card title={t("Seltenheiten")} icon={<Gem />}>
        <div className="dc-rarity">
          {TIERS.map((tier) => {
            const all = list.filter((a) => a.tier === tier);
            if (!all.length) return null;
            const rp = all.map((a) => a.rp);
            const [min, max] = [Math.min(...rp), Math.max(...rp)];
            return (
              <div key={tier}>
                <AchievementBadge id="" category={tier === "secret" ? "hidden" : "collection"} tier={tier} size={52} />
                <span>
                  <b>{TIER_LABEL[tier]}</b>
                  <small>{t("{n} von {total}", { n: all.filter((a) => a.unlockedAt).length, total: all.length })}</small>
                  <small>{min === max ? `${min} RP` : t("{min} bis {max} RP", { min, max })}</small>
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {rank.history.length > 1 && (
        <Card title={t("Deine Aufstiege")} icon={<History />}>
          <ol className="dc-rankhistory">
            {[...rank.history].reverse().map((h) => (
              <li key={h.step}>
                <RankIcon step={h.step} size={36} />
                <b>{rankLabel(h.step)}</b>
                <span>{h.rp} RP</span>
                <time>{formatDateTime(h.reachedAt)}</time>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <p className="dc-ach__rules">
        <ShieldCheck />
        <span>
          {t(
            "Rangpunkte (RP) kommen nur aus Erfolgen, jeder zählt genau einmal: Bronze 10, Silber 25, Gold 60, Diamant 150. Erfolge, für die du mindestens 30 verschiedene Tage brauchst, bringen die Hälfte mehr, geheime 10 zusätzlich. Punkte und Rang bleiben dir, auch wenn sich deine Statistiken ändern.",
          )}
        </span>
      </p>
    </div>
  );
}

/** Kleine Rangzeile für das Dashboard */
export function RankLine() {
  const rank = useShownRank();
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  if (!rank) return null;
  const { next, missing, percent } = rankProgress(rank);
  return (
    <span className="dc-rankline">
      <RankIcon step={rank.step} size={46} alive />
      <span>
        <b>
          {rankLabel(rank.step)} {rank.preview && <span className="dc-rankpreview">Demo</span>}
        </b>
        {next != null && !limit && (
          <span className="dc-ach__bar" aria-hidden>
            <span style={{ width: `${percent}%` }} />
          </span>
        )}
        <small>
          {rank.rp} RP
          {next != null && !limit && (
            <>
              {" "}
              <ArrowRight aria-hidden /> {t("noch {n} bis {rank}", { n: missing, rank: rankLabel(next) })}
            </>
          )}
        </small>
      </span>
    </span>
  );
}
