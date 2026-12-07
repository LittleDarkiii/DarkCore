// Einstellungen → Mitteilungston: eigene DARKCORE-Töne (synthetisch erzeugt) mit Vorhören und Lautstärke.
import { useRef } from "react";
import { Check, Play, Volume2, VolumeX } from "lucide-react";
import { api, isTauri } from "../../lib/api";
import { useSetting, useSettings } from "../../lib/store/settings";
import { t } from "../../lib/i18n";

export const SOUNDS = [
  { id: "ping", name: "Ping", hint: t("Hell und kurz (Standard)") },
  { id: "pulse", name: t("Puls"), hint: t("Zwei tiefe Impulse") },
  { id: "core", name: t("Kern"), hint: t("Ruhiger Dreiklang") },
  { id: "signal", name: "Signal", hint: t("Eindringlich – gut für Warnungen") },
  { id: "off", name: t("Aus"), hint: t("Nur die Mitteilung, ohne Ton") },
] as const;

export function SoundPicker() {
  const sound = useSetting("notify.sound", "ping");
  const volume = Number(useSetting("notify.volume", "80")) || 0;
  const set = useSettings((s) => s.set);
  const timer = useRef<number | undefined>(undefined);

  const preview = (id: string, vol = volume) => {
    if (isTauri() && id !== "off") void api.previewSound(id, vol).catch(() => undefined);
  };

  const choose = (id: string) => {
    void set("notify.sound", id);
    preview(id);
  };

  const changeVolume = (v: number) => {
    void set("notify.volume", String(v));
    // Nach dem Loslassen kurz vorspielen, nicht bei jedem Zwischenwert
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => preview(sound, v), 300);
  };

  return (
    <div className="dc-sounds">
      <div className="dc-sounds__list" role="radiogroup" aria-label={t("Mitteilungston")}>
        {SOUNDS.map((s) => {
          const active = sound === s.id;
          return (
            <div key={s.id} className={active ? "dc-sound is-active" : "dc-sound"}>
              <button role="radio" aria-checked={active} className="dc-sound__pick" onClick={() => choose(s.id)}>
                <span className="dc-sound__check">{active && <Check />}</span>
                <span>
                  <b>{s.name}</b>
                  <small>{s.hint}</small>
                </span>
              </button>
              {s.id !== "off" && (
                <button className="dc-iconbtn" title={t("{name} vorhören", { name: s.name })} aria-label={t("{name} vorhören", { name: s.name })} onClick={() => preview(s.id)} disabled={!isTauri()}>
                  <Play />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <label className={sound === "off" ? "dc-sounds__volume is-off" : "dc-sounds__volume"}>
        {volume === 0 || sound === "off" ? <VolumeX /> : <Volume2 />}
        <span>{t("Lautstärke")}</span>
        <input type="range" min={0} max={100} step={5} value={volume} disabled={sound === "off"} aria-label={t("Lautstärke des Mitteilungstons")} onChange={(e) => changeVolume(Number(e.target.value))} />
        <b>{volume} %</b>
      </label>
    </div>
  );
}
