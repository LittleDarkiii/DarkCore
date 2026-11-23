// Modul Systemwächter: Grenzwerte für Temperatur, Arbeitsspeicher und Speicherplatz + letzte Warnungen.
// Die Überwachung selbst läuft im Backend und nutzt die Messwerte des PC Monitors.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Cpu, HardDrive, Info, MemoryStick, MonitorCog } from "lucide-react";
import { Card, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { useMonitor } from "../../lib/store/monitor";
import { toast } from "../../lib/store/toasts";
import type { Snapshot, WatchdogRule, WatchdogRules } from "../../lib/types";
import { NotificationHistory } from "../settings/NotificationHistory";
import "./watchdog.css";

type RuleId = keyof WatchdogRules;

interface RuleInfo {
  id: RuleId;
  title: string;
  icon: ReactNode;
  unit: string;
  min: number;
  max: number;
  /** Text zur Regel; `t` = aktueller Grenzwert */
  explain: (t: number) => string;
  current: (s: Snapshot | null) => { value: number | null; text: string };
  critical?: boolean;
}

function lowestDisk(s: Snapshot) {
  return s.disks
    .filter((d) => !d.removable && d.total > 0)
    .map((d) => ({ mount: d.mount, free: d.available, pct: (d.available / d.total) * 100 }))
    .sort((a, b) => a.pct - b.pct)[0];
}

const RULES: RuleInfo[] = [
  {
    id: "cpuTemp",
    title: "CPU-Temperatur",
    icon: <Cpu />,
    unit: "°C",
    min: 50,
    max: 110,
    critical: true,
    explain: (t) => `Warnt, wenn der Prozessor länger als 30 Sekunden ${t} °C oder heißer ist – auch mitten im Spiel.`,
    current: (s) => {
      const v = s?.cpu.temperature ?? null;
      return { value: v, text: v === null ? "Nicht messbar (benötigt LibreHardwareMonitor)" : `${v.toFixed(0)} °C` };
    },
  },
  {
    id: "gpuTemp",
    title: "GPU-Temperatur",
    icon: <MonitorCog />,
    unit: "°C",
    min: 50,
    max: 110,
    critical: true,
    explain: (t) => `Warnt, wenn die Grafikkarte länger als 30 Sekunden ${t} °C oder heißer ist – auch mitten im Spiel.`,
    current: (s) => {
      const v = s?.gpu?.temperature ?? null;
      return { value: v, text: v === null ? "Nicht messbar auf dieser Grafikkarte" : `${v.toFixed(0)} °C` };
    },
  },
  {
    id: "ram",
    title: "Arbeitsspeicher",
    icon: <MemoryStick />,
    unit: "% belegt",
    min: 50,
    max: 99,
    explain: (t) => `Warnt, wenn länger als eine Minute ${t} % oder mehr belegt sind. Während eines Spiels erst danach.`,
    current: (s) => {
      if (!s || s.memory.total === 0) return { value: null, text: "–" };
      const v = (s.memory.used / s.memory.total) * 100;
      return { value: v, text: `${v.toFixed(0)} % belegt` };
    },
  },
  {
    id: "disk",
    title: "Speicherplatz",
    icon: <HardDrive />,
    unit: "% frei",
    min: 1,
    max: 50,
    explain: (t) => `Warnt, wenn auf einem internen Laufwerk nur noch ${t} % oder weniger frei sind. Während eines Spiels erst danach.`,
    current: (s) => {
      const d = s ? lowestDisk(s) : undefined;
      return d ? { value: d.pct, text: `${d.mount} ${d.pct.toFixed(0)} % frei (${formatBytes(d.free)})` } : { value: null, text: "–" };
    },
  },
];

export function WatchdogPage() {
  const { latest } = useMonitor();
  const [rules, setRules] = useState<WatchdogRules | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!isTauri()) return;
    api.watchdogGetRules().then(setRules).catch((e) => toast.error(errorText(e)));
    return () => window.clearTimeout(saveTimer.current);
  }, []);

  const change = (id: RuleId, patch: Partial<WatchdogRule>) => {
    if (!rules) return;
    const next = { ...rules, [id]: { ...rules[id], ...patch } };
    setRules(next);
    // Kurz warten, damit beim Schieben des Reglers nicht jeder Zwischenwert gespeichert wird
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api.watchdogSetRules(next).then(setRules).catch((e) => toast.error(errorText(e)));
    }, 400);
  };

  return (
    <>
      <PageHeader
        eyebrow="Modul"
        title="Systemwächter"
        description="Warnt dich, wenn dein PC zu heiß wird, der Arbeitsspeicher volläuft oder der Platz knapp wird."
      />

      <p className="dc-wd-note">
        <Info />
        Nutzt die Messwerte des PC Monitors (alle 5 Sekunden). Nach einer Warnung kommt die nächste erst, wenn sich der Wert
        deutlich erholt hat – so wirst du nicht mit Meldungen überflutet.
      </p>

      <div className="dc-wd-grid">
        {RULES.map((r) => {
          const rule = rules?.[r.id];
          const now = r.current(latest);
          const over =
            rule?.enabled && now.value !== null && (r.id === "disk" ? now.value <= rule.threshold : now.value >= rule.threshold);
          return (
            <Card key={r.id} title={r.title} icon={r.icon} className={rule?.enabled ? "dc-wd-rule" : "dc-wd-rule is-off"}>
              <div className="dc-wd-rule__top">
                <Toggle checked={!!rule?.enabled} onChange={(v) => change(r.id, { enabled: v })} label={rule?.enabled ? "Warnung an" : "Warnung aus"} disabled={!rule} />
                {r.critical && <span className="dc-wd-badge">Sofort, auch im Spiel</span>}
              </div>
              <div className="dc-wd-rule__threshold">
                <label>
                  <span>{r.id === "disk" ? "Warnen ab höchstens" : "Warnen ab"}</span>
                  <b>
                    {rule?.threshold ?? "–"} <small>{r.unit}</small>
                  </b>
                </label>
                <input
                  type="range"
                  min={r.min}
                  max={r.max}
                  step={1}
                  value={rule?.threshold ?? r.min}
                  disabled={!rule?.enabled}
                  aria-label={`${r.title}: Grenzwert`}
                  onChange={(e) => change(r.id, { threshold: Number(e.target.value) })}
                />
              </div>
              <p className="dc-wd-rule__explain">{rule ? r.explain(rule.threshold) : "Lädt …"}</p>
              <p className={over ? "dc-wd-rule__now is-over" : "dc-wd-rule__now"}>
                Jetzt: <b>{now.text}</b>
              </p>
            </Card>
          );
        })}
      </div>

      <NotificationHistory category="watchdog" title="Letzte Warnungen" limit={50} className="dc-wd-history" />
    </>
  );
}
