// Gaming-Timer (Countdown mit Benachrichtigung) + Stoppuhr.
import { useState } from "react";
import { Flag, Pause, Play, RotateCcw, Timer, X } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { isTauri } from "../../lib/api";
import { formatClock } from "../../lib/format";
import { useNow } from "../../lib/hooks/useNow";
import { swElapsed, useTimers } from "../../lib/store/timers";
import { t } from "../../lib/i18n";

const PRESETS = [5, 10, 15, 30, 45, 60];

function formatSw(ms: number) {
  const cs = Math.floor((ms % 1000) / 10);
  return `${formatClock(ms / 1000)},${String(cs).padStart(2, "0")}`;
}

export function TimerTool() {
  const { timers, start, cancel, stopwatch, swToggle, swLap, swReset } = useTimers();
  const [mode, setMode] = useState<"timer" | "stopwatch">("timer");
  const [minutes, setMinutes] = useState(20);
  const [label, setLabel] = useState("");
  // Stoppuhr braucht feinere Aktualisierung als der Countdown
  const now = useNow(mode === "stopwatch" && stopwatch.running ? 50 : 1000);

  return (
    <Card title={t("Gaming-Timer")} icon={<Timer />} className="dc-tools__timer">
      <div className="dc-segmented">
        <button className={mode === "timer" ? "is-active" : undefined} onClick={() => setMode("timer")}>
          {t("Countdown")}</button>
        <button className={mode === "stopwatch" ? "is-active" : undefined} onClick={() => setMode("stopwatch")}>
          {t("Stoppuhr")}</button>
      </div>

      {mode === "timer" ? (
        <div className="dc-timer">
          {timers.length > 0 && (
            <ul className="dc-timer__list">
              {timers.map((item) => {
                const left = (new Date(item.endsAt).getTime() - now.getTime()) / 1000;
                const pct = Math.max(0, Math.min(100, (left / item.durationSecs) * 100));
                return (
                  <li key={item.id}>
                    <div className="dc-timer__row">
                      <span className="dc-timer__label">{item.label}</span>
                      <span className="dc-timer__left">{formatClock(Math.max(0, left))}</span>
                      <button className="dc-iconbtn" title={t("Abbrechen")} onClick={() => void cancel(item.id)}>
                        <X />
                      </button>
                    </div>
                    <div className="dc-timer__bar">
                      <div style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="dc-timer__presets">
            {PRESETS.map((m) => (
              <button key={m} className={minutes === m ? "is-active" : undefined} onClick={() => setMinutes(m)}>
                {m} min
              </button>
            ))}
          </div>
          <div className="dc-field__row">
            <input
              className="dc-input dc-timer__minutes"
              type="number"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))}
              aria-label={t("Minuten")}
            />
            <input
              className="dc-input"
              placeholder={t("Bezeichnung (z. B. Pause, Essen)")}
              maxLength={60}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <Button
            icon={<Play />}
            disabled={!isTauri()}
            onClick={() => {
              void start(label || `${minutes} Minuten`, minutes * 60);
              setLabel("");
            }}
          >
            {t("Timer starten")}</Button>
          <p className="dc-tools__hint">{t("Du bekommst eine Windows-Benachrichtigung – auch wenn DARKCORE minimiert ist.")}</p>
        </div>
      ) : (
        <div className="dc-stopwatch">
          <div className="dc-stopwatch__time">{formatSw(swElapsed(stopwatch, now.getTime()))}</div>
          <div className="dc-stopwatch__actions">
            <Button icon={stopwatch.running ? <Pause /> : <Play />} onClick={swToggle}>
              {stopwatch.running ? "Pause" : "Start"}
            </Button>
            <Button variant="secondary" icon={<Flag />} onClick={swLap} disabled={!stopwatch.running}>
              {t("Runde")}</Button>
            <Button variant="ghost" icon={<RotateCcw />} onClick={swReset}>
              {t("Zurücksetzen")}</Button>
          </div>
          {stopwatch.laps.length > 0 && (
            <ol className="dc-stopwatch__laps">
              {stopwatch.laps.map((l, i) => (
                <li key={i}>
                  <span>{t("Runde {value}", { value: stopwatch.laps.length - i })}</span>
                  <b>{formatSw(l)}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Card>
  );
}
