// Rangaufstieg im ganzen Fenster. Drei Fassungen: normal, IMMORTAL und CORE (eigener Ablauf mit Zündung des Kerns).
// Erscheint wie die Erfolge nur, wenn DARKCORE sichtbar ist und kein Spiel läuft, und erst nach deren Einblendung.
// Der Ablauf hängt an Timern, nicht an Animationen: Mit „Animationen aus“ steht sofort das fertige Bild da.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { Button } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { useMoving } from "../../lib/hooks/useMoving";
import { t } from "../../lib/i18n";
import { useAchievements } from "../../lib/store/achievements";
import { useCoreShape, useRank } from "../../lib/store/rank";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { RankPromotion as Promotion } from "../../lib/types";
import { visibleAchievements } from "../achievements/achievements";
import { CoreReactor } from "./CoreReactor";
import { RankIcon } from "./RankIcon";
import { CORE_STEP, IMMORTAL_STEP, RANK_COLORS, rankLabel, rankOf } from "./ranks";

/** CORE: Zündung nach drei Herzschlägen, passend zum Ton (design/sounds/generate.py) */
const IGNITE_MS = 3400;
const REVEAL_MS = { normal: 450, immortal: 1050, core: IGNITE_MS + 900 };
const CLOSE_MS = { normal: 6500, immortal: 10_000 };

export function RankPromotion() {
  const demo = useRank((s) => s.demoPromotion);
  const real = useRank((s) => s.state?.promotion ?? null);
  const enabled = useSetting("notify.achievements", "1") !== "0";
  const busy = useAchievements((s) => s.showing || s.preview != null);
  const values = useSettings((s) => s.values);
  const pending = useAchievements((s) => (enabled && s.list ? visibleAchievements(s.list, values).some((a) => a.unlockedAt && !a.seen) : false));
  const { playing } = useMoving();
  const [shown, setShown] = useState<(Promotion & { demo: boolean }) | null>(null);
  const [visible, setVisible] = useState(document.visibilityState === "visible");

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!demo) return;
    setShown({ ...demo, demo: true });
    useRank.setState({ demoPromotion: null });
  }, [demo]);

  useEffect(() => {
    if (shown || !real || playing || !visible || busy || pending) return;
    if (!enabled) {
      useRank.getState().markSeen();
      return;
    }
    // Kurz warten, damit die Einblendung des Erfolgs erst ganz weg ist
    const id = window.setTimeout(() => {
      setShown({ ...real, demo: false });
      useRank.getState().markSeen();
    }, 500);
    return () => window.clearTimeout(id);
  }, [real, shown, playing, visible, busy, pending, enabled]);

  if (!shown) return null;
  return <Stage key={`${shown.from}-${shown.to}`} p={shown} onClose={() => setShown(null)} />;
}

function Stage({ p, onClose }: { p: Promotion & { demo: boolean }; onClose: () => void }) {
  const navigate = useNavigate();
  const { moving } = useMoving();
  const kind = p.to >= CORE_STEP ? "core" : p.to >= IMMORTAL_STEP ? "immortal" : "normal";
  const name = rankOf(p.to);
  // Beim Start festhalten: Wer mittendrin die Bewegung abschaltet, soll nicht von vorn beginnen
  const animated = useRef(moving).current;
  const [lit, setLit] = useState(!animated);
  const [revealed, setRevealed] = useState(!animated);
  const [burst, setBurst] = useState(0);
  const shape = useCoreShape();
  const button = useRef<HTMLDivElement>(null);
  const [light, mid, dark] = RANK_COLORS[name];

  useEffect(() => {
    if (kind === "core") void useRank.getState().loadCore();
    const { values } = useSettings.getState();
    const volume = Number(values["notify.volume"] ?? 70);
    if (isTauri() && values["notify.sound"] !== "off" && volume > 0) {
      void api.previewSound({ normal: "rankup", immortal: "immortal", core: "ascension" }[kind], volume).catch(() => undefined);
    }
    const timers: number[] = [];
    if (animated) {
      if (kind === "core") timers.push(window.setTimeout(() => (setLit(true), setBurst(1)), IGNITE_MS));
      timers.push(window.setTimeout(() => setRevealed(true), REVEAL_MS[kind]));
    }
    // CORE bleibt stehen, bis der Nutzer selbst weitergeht
    if (kind !== "core") timers.push(window.setTimeout(onClose, CLOSE_MS[kind]));
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener("keydown", key);
    };
    // Nur einmal je Aufstieg (der Schlüssel der Komponente wechselt mit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (revealed) button.current?.querySelector("button")?.focus();
  }, [revealed]);

  const open = () => {
    onClose();
    navigate(kind === "core" ? "/achievements?tab=rank&core" : "/achievements?tab=rank");
  };

  return (
    <div
      className={`dc-promo is-${kind}${lit ? " is-lit" : ""}${revealed ? " is-revealed" : ""}`}
      style={{ "--rank-light": light, "--rank-mid": mid, "--rank-dark": dark } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={t("Rangaufstieg: {rank}", { rank: rankLabel(p.to) })}
      onClick={(e) => e.target === e.currentTarget && kind !== "core" && onClose()}
    >
      <span className="dc-promo__rays" aria-hidden />
      {kind !== "normal" && (
        <span className="dc-promo__shards" aria-hidden>
          {Array.from({ length: kind === "core" ? 36 : 18 }, (_, i) => (
            <i key={i} style={{ "--a": `${(i * 137.5) % 360}deg`, "--d": `${(i % 7) * 0.05}s`, "--r": `${42 + ((i * 29) % 40)}vmin` } as React.CSSProperties} />
          ))}
        </span>
      )}
      <button className="dc-promo__close" aria-label={t("Schließen")} onClick={onClose}>
        <X />
      </button>
      <div className="dc-promo__body">
        {kind === "core" ? (
          <span className="dc-promo__reactor">
            <CoreReactor shape={shape} size={Math.round(Math.min(460, window.innerHeight * 0.48, window.innerWidth * 0.8))} awake={lit} burst={burst} />
          </span>
        ) : (
          <span className="dc-promo__icon">
            {p.from != null && (
              <span className="dc-promo__old">
                <RankIcon step={p.from} size={210} />
              </span>
            )}
            <span className="dc-promo__new">
              <RankIcon step={p.to} size={210} />
            </span>
          </span>
        )}
        <div className="dc-promo__text" role="status">
          <small>{p.from == null ? t("Deine Einstufung") : kind === "core" ? t("Der höchste Rang") : t("Rangaufstieg")}</small>
          <h2>{rankLabel(p.to)}</h2>
          <p className="dc-promo__from">
            {p.from != null && (
              <>
                <RankIcon step={p.from} size={26} pips={false} /> {rankLabel(p.from)} <ArrowRight aria-hidden /> <RankIcon step={p.to} size={26} pips={false} /> {rankLabel(p.to)}
              </>
            )}
            <b>+{p.gained} RP</b>
          </p>
          {p.from == null && kind !== "core" && <p>{t("Berechnet aus allem, was du schon erreicht hast.")}</p>}
          {kind === "core" && <p>{t("Dein Kern ist erwacht. Er besteht aus deiner eigenen Spielgeschichte – keiner sieht aus wie deiner.")}</p>}
          {p.demo && <p className="dc-rankpreview">Demo-Vorschau – es wird nichts gespeichert</p>}
          <div className="dc-promo__actions" ref={button}>
            <Button onClick={open}>{kind === "core" ? t("Kernkammer betreten") : t("Rang ansehen")}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
