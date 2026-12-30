// Erfolgs-Vitrine im Mini-Modus: angepinnte Erfolge oder der aktuelle Rang.
// Liest nur. Freigeschaltet, gemeldet und eingeblendet wird weiterhin allein im Hauptfenster und Tracker.
import { memo, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isTauri } from "../../lib/api";
import { t } from "../../lib/i18n";
import { useRank, useShownRank } from "../../lib/store/rank";
import { useSetting, useSettings } from "../../lib/store/settings";
import { useTracker } from "../../lib/store/tracker";
import type { Achievement, RankState } from "../../lib/types";
import { AchievementBadge } from "../achievements/AchievementBadge";
import { parsePins, PIN_SETTING, visibleAchievements } from "../achievements/achievements";
import { RankIcon } from "../ranks/RankIcon";
import { rankLabel, rankProgress } from "../ranks/ranks";
import { GOAL_KEYS } from "../statistics/goals";
import type { MiniShowcase } from "./items";

/** Fortschritt ändert sich nur langsam, neue Erfolge und Spielwechsel kommen sofort */
const REFRESH_MS = 5 * 60_000;

/** Zählt hoch, wenn sich an Erfolgen oder Rang etwas geändert haben kann */
function useRefresh(): number {
  const revision = useTracker((s) => s.revision);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const next = () => setTick((n) => n + 1);
    const id = window.setInterval(next, REFRESH_MS);
    const stops = isTauri() ? ["achievements://changed", "achievements://listed"].map((e) => listen(e, next)) : [];
    return () => {
      window.clearInterval(id);
      stops.forEach((s) => void s.then((off) => off()));
    };
  }, []);
  return revision + tick;
}

// memo: Die Uhr daneben zeichnet das Fenster jede Sekunde neu, die Vitrine nicht
export const ShowcaseBlock = memo(function ShowcaseBlock({ mode }: { mode: MiniShowcase }) {
  return mode === "rank" ? <Rank /> : <Pins />;
});

function Pins() {
  const raw = useSetting(PIN_SETTING);
  const values = useSettings((s) => s.values);
  const refresh = useRefresh();
  const [list, setList] = useState<Achievement[] | null>(null);
  useEffect(() => {
    const ids = parsePins(raw);
    if (!ids.length || !isTauri()) {
      setList([]);
      return;
    }
    let alive = true;
    api
      .pinnedAchievements(ids)
      .then((l) => alive && setList(l))
      // Vorige Anzeige behalten, beim nächsten Anlass erneut
      .catch(() => alive && setList((l) => l ?? []));
    return () => {
      alive = false;
    };
  }, [raw, refresh]);
  const shown = useMemo(() => list && visibleAchievements(list, values), [list, values]);
  return shown && <PinsView list={shown} />;
}

function Rank() {
  const refresh = useRefresh();
  const rank = useShownRank();
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  useEffect(() => void useRank.getState().load(), [refresh]);
  return rank && <RankView rank={rank} limit={limit} />;
}

export function PinsView({ list }: { list: Achievement[] }) {
  if (!list.length) return <p className="dc-mini__hint">{t("Noch keine Favoriten ausgewählt")}</p>;
  return (
    <div className="dc-mini__group">
      {list.map((a) => (
        <div key={a.id} className={`dc-mini__trophy${a.unlockedAt ? " is-met" : ""}`} title={a.description ?? undefined}>
          <AchievementBadge id={a.id} category={a.category} tier={a.tier} locked={!a.unlockedAt} size={24} />
          <span className="dc-mini__trophyname">{a.name}</span>
          <span className="dc-mini__value">{a.percent} %</span>
          <Meter percent={a.percent} />
        </div>
      ))}
    </div>
  );
}

/** `limit`: Mit einer Spielzeit-Grenze keine Anreize zum Weiterspielen zeigen */
export function RankView({ rank, limit }: { rank: Pick<RankState, "rp" | "step" | "steps">; limit: boolean }) {
  const { next, missing, percent } = rankProgress(rank);
  const open = next != null && !limit;
  return (
    <div className="dc-mini__trophy is-rank">
      <RankIcon step={rank.step} size={34} />
      <span className="dc-mini__ranktext">
        <b>{rankLabel(rank.step)}</b>
        {open && <small>{t("noch {n} bis {rank}", { n: missing, rank: rankLabel(next) })}</small>}
      </span>
      <span className="dc-mini__value">{rank.rp} RP</span>
      {open && <Meter percent={percent} />}
    </div>
  );
}

const Meter = ({ percent }: { percent: number }) => (
  <span className="dc-mini__meter" aria-hidden>
    <span style={{ width: `${percent}%` }} />
  </span>
);
