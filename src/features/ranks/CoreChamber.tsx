// Kernkammer: die Belohnung für CORE. Vorher ruht der Kern versiegelt, danach lebt er und erklärt sich selbst.
import { useEffect, useRef, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Atom, Copy, Flame, HeartPulse, ImageDown, Lock, Orbit, Sparkles } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDate, formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useCoreShape, useRank } from "../../lib/store/rank";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { CoreDna } from "../../lib/types";
import { useSeasonClock } from "../season/useSeason";
import { CoreReactor } from "./CoreReactor";
import { renderCoreCard } from "./coreCard";
import { CORE_DASHBOARD_SETTING, CORE_LOGO_SETTING } from "./coreSettings";

const EMPTY: CoreDna = { hours: [], games: [], totalSecs: 0, daysPlayed: 0, longestStreak: 0, completed: 0, since: null };

/** `focus`: jeder neue Wert rollt die Kernkammer ins Bild */
export function CoreChamber({ awake, reachedAt, focus, preview }: { awake: boolean; preview?: boolean; reachedAt: string | null; focus?: string }) {
  const dna = useRank((s) => s.core) ?? EMPTY;
  const shape = useCoreShape();
  const [burst, setBurst] = useState(0);
  const [busy, setBusy] = useState(false);
  const name = useSetting("user.name").trim();
  const demo = useSeasonClock((s) => s.demo);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => void useRank.getState().loadCore(), []);
  useEffect(() => {
    if (!focus) return;
    const go = () => ref.current?.scrollIntoView({ block: "center" });
    go();
    // Noch einmal, wenn nachgeladene Teile der Seite an ihrem Platz sind
    const id = window.setTimeout(go, 400);
    return () => window.clearTimeout(id);
  }, [focus]);

  const share = async (how: "file" | "clipboard") => {
    setBusy(true);
    try {
      const blob = await renderCoreCard({ dna, shape, name, reachedAt, demo });
      if (how === "clipboard") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(t("Bild in die Zwischenablage kopiert – z. B. in Discord einfügen"));
      } else {
        const path = await saveDialog({ title: t("Deinen Kern speichern"), defaultPath: "darkcore-core.png", filters: [{ name: "PNG", extensions: ["png"] }] });
        if (!path) return;
        await api.savePng(path, Array.from(new Uint8Array(await blob.arrayBuffer())));
        toast.success(t("Bild gespeichert"));
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const facts = [
    { icon: <Flame />, title: t("24 Flammen"), text: dna.totalSecs ? t("Deine Tageszeiten. Die längste steht bei {hour} Uhr.", { hour: shape.peakHour }) : t("Deine Tageszeiten: Je mehr du zu einer Stunde spielst, desto länger die Flamme.") },
    { icon: <Orbit />, title: t("Ringe"), text: dna.games.length ? dna.games.map((g) => g.name).join(", ") : t("Deine meistgespielten Spiele, je Spiel ein Ring.") },
    { icon: <Sparkles />, title: t("Funken"), text: tp(dna.completed, "{n} durchgespieltes Spiel kreist um den Kern.", "{n} durchgespielte Spiele kreisen um den Kern.") },
    { icon: <HeartPulse />, title: t("Herzschlag"), text: tp(dna.longestStreak, "Deine längste Serie: {n} Tag. Je länger, desto schneller.", "Deine längste Serie: {n} Tage. Je länger, desto schneller.") },
  ];

  return (
    <div ref={ref}>
      <Card title={t("Kernkammer")} icon={awake ? <Atom /> : <Lock />}>
        <div className={awake ? "dc-chamber is-awake" : "dc-chamber"}>
          <button type="button" className="dc-chamber__core" disabled={!awake} title={awake ? t("Kern überladen") : undefined} aria-label={awake ? t("Kern überladen") : t("Versiegelter Kern")} onClick={() => setBurst((n) => n + 1)}>
            <CoreReactor shape={shape} size={340} awake={awake} burst={burst} />
            {!awake && (
              <svg className="dc-chamber__seal" viewBox="0 0 100 100" aria-hidden>
                <circle cx="50" cy="50" r="46" />
                <circle cx="50" cy="50" r="38" strokeDasharray="14 6" />
                <path d="M50 4V20M50 80V96M4 50H20M80 50H96" />
              </svg>
            )}
          </button>
          <div className="dc-chamber__text">
            <small className="dc-eyebrow">{awake ? (reachedAt ? t("Erwacht am {date}", { date: formatDate(reachedAt) }) : "CORE") : t("Belohnung für CORE")} {preview && <span className="dc-rankpreview">Demo-Vorschau</span>}</small>
            <h3>{awake ? t("Dein Kern") : t("Der Kern schläft")}</h3>
            <p>
              {awake
                ? t("Diesen Kern gibt es genau einmal: Er ist aus deiner Spielgeschichte gebaut und wächst mit ihr weiter.")
                : t("In DARKCORE schlummert ein Reaktor, gebaut aus deiner Spielgeschichte. Er erwacht, wenn du CORE erreichst: hier, oben im Dashboard und im Logo.")}
            </p>
            <ul>
              {facts.map((f) => (
                <li key={f.title}>
                  {f.icon}
                  <span>
                    <b>{f.title}</b>
                    <small>{f.text}</small>
                  </span>
                </li>
              ))}
            </ul>
            {awake && (
              <>
                {dna.totalSecs > 0 && (
                  <p className="dc-text-secondary">
                    {tp(dna.daysPlayed, "{time} an {n} Spieltag", "{time} an {n} Spieltagen", { time: formatPlaytime(dna.totalSecs) })}
                  </p>
                )}
                <div className="dc-chamber__row">
                  <Button size="sm" icon={<ImageDown />} disabled={busy || !isTauri()} onClick={() => void share("file")}>
                    {t("Als Bild speichern")}
                  </Button>
                  <Button size="sm" variant="secondary" icon={<Copy />} disabled={busy} onClick={() => void share("clipboard")}>
                    {t("Bild kopieren")}
                  </Button>
                </div>
                <div className="dc-chamber__row">
                  <Toggle setting={CORE_DASHBOARD_SETTING} label={t("Kern im Dashboard zeigen")} />
                  <Toggle setting={CORE_LOGO_SETTING} label={t("Erwachtes Logo zeigen")} />
                </div>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function Toggle({ setting, label }: { setting: string; label: string }) {
  const on = useSetting(setting, "1") !== "0";
  const set = useSettings((s) => s.set);
  return (
    <label className="dc-chamber__toggle">
      <input type="checkbox" checked={on} onChange={(e) => void set(setting, e.target.checked ? "1" : "0")} />
      {label}
    </label>
  );
}
