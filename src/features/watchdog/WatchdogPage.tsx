// Modul Systemwächter: Grenzwerte für Temperatur, Arbeitsspeicher und Speicherplatz + letzte Warnungen.
// Die Überwachung selbst läuft im Backend und nutzt die Messwerte des PC Monitors.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Cpu, HardDrive, Info, MemoryStick, MonitorCog, Plus, Trash2 } from "lucide-react";
import { Button, Card, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { useMonitor } from "../../lib/store/monitor";
import { toast } from "../../lib/store/toasts";
import type { DiskStats, Snapshot, WatchdogDiskRule, WatchdogRule, WatchdogRules } from "../../lib/types";
import { NotificationHistory } from "../settings/NotificationHistory";
import { DISK_MAX, DISK_MIN, disksForRule, freePct, MAX_DISK_RULES, normalizeMount } from "./disks";
import "./watchdog.css";
import { t, tj } from "../../lib/i18n";

type RuleId = "cpuTemp" | "gpuTemp" | "ram";

interface RuleInfo {
  id: RuleId;
  title: string;
  icon: ReactNode;
  unit: string;
  min: number;
  max: number;
  /** Text zur Regel; `t` = aktueller Grenzwert */
  explain: (item: number) => string;
  current: (s: Snapshot | null) => { value: number | null; text: string };
  critical?: boolean;
}

const RULES: RuleInfo[] = [
  {
    id: "cpuTemp",
    title: t("CPU-Temperatur"),
    icon: <Cpu />,
    unit: "°C",
    min: 50,
    max: 110,
    critical: true,
    explain: (item) => t("Warnt, wenn der Prozessor länger als 30 Sekunden {item} °C oder heißer ist – auch mitten im Spiel.", { item }),
    current: (s) => {
      const v = s?.cpu.temperature ?? null;
      return { value: v, text: v === null ? t("Nicht messbar – siehe Einstellungen → CPU-Temperatur") : `${v.toFixed(0)} °C` };
    },
  },
  {
    id: "gpuTemp",
    title: t("GPU-Temperatur"),
    icon: <MonitorCog />,
    unit: "°C",
    min: 50,
    max: 110,
    critical: true,
    explain: (item) => t("Warnt, wenn die Grafikkarte länger als 30 Sekunden {item} °C oder heißer ist – auch mitten im Spiel.", { item }),
    current: (s) => {
      const v = s?.gpu?.temperature ?? null;
      return { value: v, text: v === null ? t("Nicht messbar auf dieser Grafikkarte") : `${v.toFixed(0)} °C` };
    },
  },
  {
    id: "ram",
    title: t("Arbeitsspeicher"),
    icon: <MemoryStick />,
    unit: t("% belegt"),
    min: 50,
    max: 99,
    explain: (item) => t("Warnt, wenn länger als eine Minute {item} % oder mehr belegt sind. Während eines Spiels erst danach.", { item }),
    current: (s) => {
      if (!s || s.memory.total === 0) return { value: null, text: "–" };
      const v = (s.memory.used / s.memory.total) * 100;
      return { value: v, text: t("{value} % belegt", { value: v.toFixed(0) }) };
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

  const save = (next: WatchdogRules, delay = 400) => {
    setRules(next);
    // Kurz warten, damit beim Schieben des Reglers nicht jeder Zwischenwert gespeichert wird
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api.watchdogSetRules(next).then(setRules).catch((e) => toast.error(errorText(e)));
    }, delay);
  };
  const change = (id: RuleId, patch: Partial<WatchdogRule>) => rules && save({ ...rules, [id]: { ...rules[id], ...patch } });

  return (
    <>
      <PageHeader
        eyebrow={t("Modul")}
        title={t("Systemwächter")}
        description={t("Warnt dich, wenn dein PC zu heiß wird, der Arbeitsspeicher volläuft oder der Platz knapp wird.")}
      />

      <p className="dc-wd-note">
        <Info />
        {t("Nutzt die Messwerte des PC Monitors (alle 5 Sekunden). Nach einer Warnung kommt die nächste erst, wenn sich der Wert deutlich erholt hat – so wirst du nicht mit Meldungen überflutet.")}</p>

      <div className="dc-wd-grid">
        {RULES.map((r) => {
          const rule = rules?.[r.id];
          const now = r.current(latest);
          const over = rule?.enabled && now.value !== null && now.value >= rule.threshold;
          return (
            <Card key={r.id} title={r.title} icon={r.icon} className={rule?.enabled ? "dc-wd-rule" : "dc-wd-rule is-off"}>
              <div className="dc-wd-rule__top">
                <Toggle checked={!!rule?.enabled} onChange={(v) => change(r.id, { enabled: v })} label={rule?.enabled ? t("Warnung an") : t("Warnung aus")} disabled={!rule} />
                {r.critical && <span className="dc-wd-badge">{t("Sofort, auch im Spiel")}</span>}
              </div>
              <div className="dc-wd-rule__threshold">
                <label>
                  <span>{t("Warnen ab")}</span>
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
                  aria-label={t("{title}: Grenzwert", { title: r.title })}
                  onChange={(e) => change(r.id, { threshold: Number(e.target.value) })}
                />
              </div>
              <p className="dc-wd-rule__explain">{rule ? r.explain(rule.threshold) : t("Lädt …")}</p>
              <p className={over ? "dc-wd-rule__now is-over" : "dc-wd-rule__now"}>
                {tj("Jetzt: <b>{text}</b>", { text: now.text })}
              </p>
            </Card>
          );
        })}
        <DiskRulesCard rules={rules?.disks ?? null} disks={latest?.disks ?? []} onChange={(disks) => rules && save({ ...rules, disks }, 400)} />
      </div>

      <NotificationHistory category="watchdog" title={t("Letzte Warnungen")} limit={50} className="dc-wd-history" />
    </>
  );
}

// ── Speicherplatz: mehrere Regeln, je Laufwerk wählbar ───────

function driveName(d: DiskStats) {
  return `${d.mount}${d.label ? ` ${d.label}` : ""}${d.removable ? t(" (extern)") : ""}`;
}

function DiskRulesCard({
  rules,
  disks,
  onChange,
}: {
  rules: WatchdogDiskRule[] | null;
  disks: DiskStats[];
  onChange: (rules: WatchdogDiskRule[]) => void;
}) {
  const list = rules ?? [];
  const update = (i: number, patch: Partial<WatchdogDiskRule>) => onChange(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => onChange(list.filter((_, j) => j !== i));
  const add = () => {
    // Vorschlag: das erste Laufwerk, für das es noch keine eigene Regel gibt
    const used = new Set(list.map((r) => normalizeMount(r.mount)));
    const free = disks.find((d) => d.total > 0 && !used.has(normalizeMount(d.mount)));
    onChange([...list, { mount: free ? normalizeMount(free.mount) : "", enabled: true, threshold: 10 }]);
  };

  return (
    <Card
      title={t("Speicherplatz")}
      icon={<HardDrive />}
      className="dc-wd-rule dc-wd-disks"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={add} disabled={!rules || list.length >= MAX_DISK_RULES}>
          {t("Warnung hinzufügen")}</Button>
      }
    >
      <p className="dc-wd-rule__explain">
        {t("Warnt, wenn auf einem Laufwerk nur noch wenig Platz frei ist. Wähle „Alle internen Laufwerke“ oder ein bestimmtes Laufwerk – du kannst auch mehrere Warnungen anlegen, z. B. für C: und für deine Spiele-Festplatte. Während eines Spiels kommt die Meldung erst danach.")}</p>
      {rules && list.length === 0 && <p className="dc-wd-disks__empty">{t("Keine Speicherplatz-Warnung eingerichtet.")}</p>}
      <ul className="dc-wd-disks__list">
        {list.map((r, i) => (
          <DiskRuleRow key={i} rule={r} disks={disks} onChange={(p) => update(i, p)} onRemove={() => remove(i)} />
        ))}
      </ul>
    </Card>
  );
}

function DiskRuleRow({
  rule,
  disks,
  onChange,
  onRemove,
}: {
  rule: WatchdogDiskRule;
  disks: DiskStats[];
  onChange: (patch: Partial<WatchdogDiskRule>) => void;
  onRemove: () => void;
}) {
  const target = normalizeMount(rule.mount);
  const known = disks.some((d) => normalizeMount(d.mount) === target);
  const checked = disksForRule(rule, disks);
  const lowest = [...checked].sort((a, b) => freePct(a) - freePct(b))[0];
  const over = rule.enabled && lowest !== undefined && freePct(lowest) <= rule.threshold;
  const name = target ? `Laufwerk ${target}` : t("Alle internen Laufwerke");

  return (
    <li className={rule.enabled ? "dc-wd-disk" : "dc-wd-disk is-off"}>
      <div className="dc-wd-disk__head">
        <select className="dc-input" value={target} aria-label={t("Laufwerk")} onChange={(e) => onChange({ mount: e.target.value })}>
          <option value="">{t("Alle internen Laufwerke")}</option>
          {disks
            .filter((d) => d.total > 0)
            .map((d) => (
              <option key={d.mount} value={normalizeMount(d.mount)}>
                {driveName(d)}
              </option>
            ))}
          {target && !known && <option value={target}>{t("{target} (nicht verbunden)", { target })}</option>}
        </select>
        <Toggle checked={rule.enabled} onChange={(v) => onChange({ enabled: v })} label={rule.enabled ? "An" : t("Aus")} />
        <button className="dc-iconbtn" title={t("Warnung entfernen")} aria-label={t("{name}: Warnung entfernen", { name })} onClick={onRemove}>
          <Trash2 />
        </button>
      </div>
      <div className="dc-wd-rule__threshold">
        <label>
          <span>{t("Warnen ab höchstens")}</span>
          <b>
            {tj("{threshold} <small>% frei</small>", { threshold: rule.threshold })}
          </b>
        </label>
        <input
          type="range"
          min={DISK_MIN}
          max={DISK_MAX}
          step={1}
          value={rule.threshold}
          disabled={!rule.enabled}
          aria-label={t("{name}: Grenzwert", { name })}
          onChange={(e) => onChange({ threshold: Number(e.target.value) })}
        />
      </div>
      <p className={over ? "dc-wd-rule__now is-over" : "dc-wd-rule__now"}>
        {tj("Jetzt: <b>{value}</b>{value2}", { value: lowest
            ? `${target ? "" : `${lowest.mount} `}${freePct(lowest).toFixed(0)} % frei (${formatBytes(lowest.available)})`
            : target && !known
              ? t("Laufwerk gerade nicht verbunden")
              : "–", value2: !target && checked.length > 1 && <span className="dc-wd-disk__count"> · knappstes von {checked.length} Laufwerken</span> })}
      </p>
    </li>
  );
}
