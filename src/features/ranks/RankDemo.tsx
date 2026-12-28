// Vorschau des Rangsystems – nur in der Demo-Version (Entwickler-Zubehör auf der Seite „Erfolge“).
// Bewusst nur auf Deutsch und ohne t(): Nutzer der echten App sehen diese Ansicht nie.
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Atom, Play, RotateCcw, Trophy } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { useRank } from "../../lib/store/rank";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import { CORE_STEP, RANK_PREVIEW_SETTING, rankLabel } from "./ranks";
import { RankIcon } from "./RankIcon";

const PROMOTIONS: [string, number | null, number][] = [
  ["Erste Einstufung", null, 7],
  ["BRONZE 1 → 2", 3, 4],
  ["GOLD 3 → PLATINUM 1", 11, 12],
  ["Mehrere auf einmal", 4, 10],
  ["ASCENDANT 3 → IMMORTAL 1", 20, 21],
  ["IMMORTAL 3 → CORE", 23, 24],
];

export default function RankDemo() {
  const preview = useSetting(RANK_PREVIEW_SETTING, "");
  const set = useSettings((s) => s.set);
  const steps = useRank((s) => s.state?.steps);
  const [, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const choose = (step: string) => void set(RANK_PREVIEW_SETTING, step);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      choose("");
      await action();
      await useGames.getState().load();
      useTracker.getState().bump();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Rangsystem ansehen (nur Demo)" icon={<Trophy />}>
      <div className="dc-achdemo">
        <section>
          <h4>1. So sieht es mit CORE aus</h4>
          <p>Zeigt überall die Oberfläche eines Nutzers mit CORE: Kernkammer, Kern im Dashboard und erwachtes Logo. Es wird nichts gespeichert, der echte Rang der Demo bleibt.</p>
          <div className="dc-achdemo__row">
            <Button
              size="sm"
              variant={preview === String(CORE_STEP) ? "primary" : "secondary"}
              icon={<Atom />}
              onClick={() => {
                choose(String(CORE_STEP));
                setParams({ tab: "rank", core: "" }, { replace: true });
              }}
            >
              CORE-Vorschau einschalten
            </Button>
            <Button size="sm" variant="ghost" icon={<RotateCcw />} disabled={!preview} onClick={() => choose("")}>
              Vorschau aus
            </Button>
          </div>
        </section>
        <section>
          <h4>2. Jeden Rang ansehen</h4>
          <div className="dc-rankpick">
            {Array.from({ length: CORE_STEP + 1 }, (_, i) => (
              <button key={i} type="button" title={rankLabel(i)} aria-label={rankLabel(i)} aria-pressed={preview === String(i)} onClick={() => choose(String(i))}>
                <RankIcon step={i} size={40} />
              </button>
            ))}
          </div>
        </section>
        <section>
          <h4>3. Aufstiege abspielen (mit Ton)</h4>
          <div className="dc-achdemo__row">
            {PROMOTIONS.map(([label, from, to]) => (
              <Button
                key={label}
                size="sm"
                variant={to === CORE_STEP ? "primary" : "secondary"}
                icon={<Play />}
                onClick={() => useRank.setState({ demoPromotion: { from, to, gained: steps ? steps[to]! - (from == null ? 0 : steps[from]!) : 0 } })}
              >
                {label}
              </Button>
            ))}
          </div>
        </section>
        <section>
          <h4>4. CORE wirklich erreichen</h4>
          <p>Ersetzt die Demo-Daten durch rund drei Jahre Spielzeit und Musik und lässt die echte Berechnung entscheiden. Dauert ein paar Sekunden.</p>
          <div className="dc-achdemo__row">
            <Button size="sm" variant="secondary" icon={<Atom />} disabled={busy} onClick={() => void run(() => api.demoRun("core"))}>
              Drei Jahre im Zeitraffer
            </Button>
            <Button size="sm" variant="ghost" icon={<RotateCcw />} disabled={busy} onClick={() => void run(() => api.demoRestore())}>
              Beispieldaten zurückholen
            </Button>
          </div>
        </section>
      </div>
    </Card>
  );
}
