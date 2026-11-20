import { X } from "lucide-react";
import { isTauri } from "../../../lib/api";
import { formatClock } from "../../../lib/format";
import { useNow } from "../../../lib/hooks/useNow";
import { useTimers } from "../../../lib/store/timers";

const QUICK = [15, 30, 60];

/** Laufende Gaming-Timer + Schnellstart. */
export function TimerWidget() {
  const { timers, start, cancel } = useTimers();
  const now = useNow(1000);

  return (
    <div className="dc-timerwidget">
      {timers.length ? (
        <ul>
          {timers.slice(0, 3).map((t) => (
            <li key={t.id}>
              <span>{t.label}</span>
              <b>{formatClock(Math.max(0, (new Date(t.endsAt).getTime() - now.getTime()) / 1000))}</b>
              <button className="dc-iconbtn" title="Abbrechen" onClick={() => void cancel(t.id)}>
                <X />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dc-text-secondary">Kein Timer aktiv.</p>
      )}
      <div className="dc-timerwidget__quick">
        {QUICK.map((m) => (
          <button key={m} disabled={!isTauri()} onClick={() => void start(`${m} Minuten`, m * 60)}>
            {m} min
          </button>
        ))}
      </div>
    </div>
  );
}
