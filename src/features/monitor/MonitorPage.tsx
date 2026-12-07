// PC Monitor – echte Live-Werte. Was nicht messbar ist, wird als „Nicht verfügbar“ mit Begründung angezeigt.
import { useState, type ReactNode } from "react";
import { Activity, Cpu, Gpu, HardDrive, Info, ListTree, Loader2, MemoryStick, Network, Usb } from "lucide-react";
import { ChartLegend, LineChart, Meter, niceBytes } from "../../components/charts";
import { Card, EmptyState, PageHeader } from "../../components/ui";
import { isTauri } from "../../lib/api";
import {
  formatBytes,
  formatDuration,
  formatMhz,
  formatPercent,
  formatRate,
  formatTemp,
} from "../../lib/format";
import { HISTORY_LENGTH, useMonitor } from "../../lib/store/monitor";
import type { Snapshot } from "../../lib/types";
import { ProcessesView } from "./ProcessesView";
import "./monitor.css";
import { t, tj } from "../../lib/i18n";

const pct = (used: number | null | undefined, total: number | null | undefined) =>
  used != null && total ? (used / total) * 100 : null;

type MonitorTab = "hardware" | "processes";

const DESCRIPTION: Record<MonitorTab, string> = {
  hardware: t("Echte Live-Werte deiner Hardware. Gemessen wird nur, solange diese Seite geöffnet ist."),
  processes: t("Was gerade auf deinem PC läuft – hängende Programme lassen sich hier beenden. Gemessen wird nur, solange dieser Reiter offen ist."),
};

export function MonitorPage() {
  const [tab, setTab] = useState<MonitorTab>("hardware");
  const tabs = (
    <div className="dc-segmented dc-monitor__tabs" role="tablist" aria-label={t("Ansicht")}>
      <button role="tab" aria-selected={tab === "hardware"} className={tab === "hardware" ? "is-active" : undefined} onClick={() => setTab("hardware")}>
        <Activity /> {t("Hardware")}</button>
      <button role="tab" aria-selected={tab === "processes"} className={tab === "processes" ? "is-active" : undefined} onClick={() => setTab("processes")}>
        <ListTree /> {t("Prozesse")}</button>
    </div>
  );
  // Jeder Reiter misst nur, solange er sichtbar ist (eigene Komponente = eigene Abfrage).
  return tab === "hardware" ? <HardwareView tabs={tabs} /> : <ProcessesView tabs={tabs} description={DESCRIPTION.processes} />;
}

function HardwareView({ tabs }: { tabs: ReactNode }) {
  const { latest, history, error } = useMonitor();

  return (
    <>
      <PageHeader
        eyebrow={t("System")}
        title={t("PC Monitor")}
        description={DESCRIPTION.hardware}
        actions={
          latest && (
            <span className="dc-live">
              <span className="dc-live__dot" /> {t("Live · 1 s")}</span>
          )
        }
      />
      {tabs}

      {!isTauri() ? (
        <EmptyState icon={<Activity />} title={t("Nur in der App verfügbar")} text={t("Hardwarewerte können nur in DARKCORE selbst gemessen werden.")} />
      ) : error ? (
        <EmptyState icon={<Activity />} title={t("Messung nicht möglich")} text={error} />
      ) : !latest ? (
        <div className="dc-monitor__starting">
          <Loader2 className="dc-spin" /> {t("Messung startet …")}</div>
      ) : (
        <div className="dc-monitor">
          <CpuCard snap={latest} history={history} />
          <GpuCard snap={latest} history={history} />
          <MemoryCard snap={latest} history={history} />
          <NetworkCard snap={latest} history={history} />
          <DisksCard snap={latest} />
        </div>
      )}
    </>
  );
}

interface CardProps {
  snap: Snapshot;
  history: Snapshot[];
}

// ── Bausteine ────────────────────────────────────────────────

function BigStat({ value, label, sub }: { value: string; label: string; sub?: ReactNode }) {
  return (
    <div className="dc-bigstat">
      <span className="dc-bigstat__value">{value}</span>
      <span className="dc-bigstat__label">{label}</span>
      {sub && <span className="dc-bigstat__sub">{sub}</span>}
    </div>
  );
}

/** Ein Detailwert. Ohne Wert: „Nicht verfügbar“ mit Erklärung beim Darüberfahren. */
function Detail({ label, value, missing }: { label: string; value: string | null; missing?: string }) {
  return (
    <div className="dc-detail">
      <span className="dc-detail__label">{label}</span>
      {value != null ? (
        <span className="dc-detail__value">{value}</span>
      ) : (
        <span className="dc-detail__na" title={missing}>
          {tj("Nicht verfügbar {value}", { value: missing && <Info /> })}
        </span>
      )}
    </div>
  );
}

// ── CPU ──────────────────────────────────────────────────────

const CPU_TEMP_HINT =
  t("Windows stellt die CPU-Temperatur nicht ohne Zusatzsoftware bereit. Anleitung und Download: Einstellungen → CPU-Temperatur (LibreHardwareMonitor).");

function CpuCard({ snap, history }: CardProps) {
  const { cpu } = snap;
  return (
    <Card title={t("Prozessor")} icon={<Cpu />} className="dc-monitor__half">
      <div className="dc-monitor__top">
        <BigStat value={formatPercent(cpu.usage)} label={t("Auslastung")} sub={cpu.model} />
        <div className="dc-details">
          <Detail label={t("Takt")} value={cpu.clockMhz != null ? formatMhz(cpu.clockMhz) : null} missing={t("Leistungszähler nicht verfügbar")} />
          <Detail
            label={t("Temperatur")}
            value={cpu.temperature != null ? formatTemp(cpu.temperature) : null}
            missing={CPU_TEMP_HINT}
          />
          <Detail
            label={t("Kerne / Threads")}
            value={`${cpu.physicalCores ?? "—"} / ${cpu.threads}`}
          />
          <Detail label={t("Basistakt")} value={cpu.baseClockMhz != null ? formatMhz(cpu.baseClockMhz) : null} />
        </div>
      </div>
      <LineChart
        ariaLabel={t("CPU-Auslastung")}
        series={[{ label: "CPU", color: "var(--dc-accent)", values: history.map((h) => h.cpu.usage) }]}
        max={100}
        slots={HISTORY_LENGTH}
        format={(v) => formatPercent(v)}
      />
      <div className="dc-cores" aria-label={t("Auslastung je Thread")}>
        {cpu.perCore.map((v, i) => (
          <div key={i} className="dc-core" title={t("Thread {value}: {v}", { value: i + 1, v: formatPercent(v) })}>
            <div className="dc-core__bar">
              <div className="dc-core__fill" style={{ height: `${v}%` }} />
            </div>
            <span>{i + 1}</span>
          </div>
        ))}
      </div>
      {cpu.temperatureSource && <p className="dc-monitor__source">{t("Temperatur über {temperatureSource}", { temperatureSource: cpu.temperatureSource })}</p>}
    </Card>
  );
}

// ── GPU ──────────────────────────────────────────────────────

function GpuCard({ snap, history }: CardProps) {
  const { gpu } = snap;
  if (!gpu) {
    return (
      <Card title={t("Grafikkarte")} icon={<Gpu />} className="dc-monitor__half">
        <EmptyState compact icon={<Gpu />} title={t("Keine Grafikkarte erkannt")} text={t("Windows meldet keine messbare Grafikkarte.")} />
      </Card>
    );
  }
  const nvidiaOnly = gpu.source === "nvml" ? undefined : t("Nur bei NVIDIA-Grafikkarten verfügbar");
  return (
    <Card title={t("Grafikkarte")} icon={<Gpu />} className="dc-monitor__half">
      <div className="dc-monitor__top">
        <BigStat value={formatPercent(gpu.usage)} label={t("Auslastung")} sub={gpu.name} />
        <div className="dc-details">
          <Detail label={t("Temperatur")} value={gpu.temperature != null ? formatTemp(gpu.temperature) : null} missing={nvidiaOnly} />
          <Detail label={t("Chip-Takt")} value={gpu.coreClockMhz != null ? formatMhz(gpu.coreClockMhz) : null} missing={nvidiaOnly} />
          <Detail label={t("Speichertakt")} value={gpu.memoryClockMhz != null ? formatMhz(gpu.memoryClockMhz) : null} missing={nvidiaOnly} />
          <Detail
            label={t("Leistung")}
            value={gpu.powerWatts != null ? `${Math.round(gpu.powerWatts)} W` : null}
            missing={nvidiaOnly ?? t("Diese Karte meldet keinen Stromverbrauch")}
          />
          <Detail
            label={t("Lüfter")}
            value={gpu.fanPercent != null ? formatPercent(gpu.fanPercent) : null}
            missing={nvidiaOnly ?? t("Diese Karte meldet keine Lüfterdrehzahl")}
          />
        </div>
      </div>
      <LineChart
        ariaLabel={t("GPU-Auslastung")}
        series={[{ label: "GPU", color: "var(--dc-accent)", values: history.map((h) => h.gpu?.usage ?? null) }]}
        max={100}
        slots={HISTORY_LENGTH}
        format={(v) => formatPercent(v)}
      />
      <Meter
        label={t("Grafikspeicher (VRAM)")}
        percent={pct(gpu.vramUsed, gpu.vramTotal)}
        value={gpu.vramUsed != null ? `${formatBytes(gpu.vramUsed)} / ${formatBytes(gpu.vramTotal)}` : "—"}
      />
      {gpu.source === "windows" && (
        <p className="dc-monitor__source">{t("Werte über Windows (herstellerunabhängig). Detailwerte gibt es bei NVIDIA-Karten.")}</p>
      )}
    </Card>
  );
}

// ── Arbeitsspeicher ──────────────────────────────────────────

function MemoryCard({ snap, history }: CardProps) {
  const { memory } = snap;
  const used = pct(memory.used, memory.total);
  return (
    <Card title={t("Arbeitsspeicher")} icon={<MemoryStick />} className="dc-monitor__third">
      <BigStat value={formatPercent(used)} label="belegt" sub={t("{used} von {total}", { used: formatBytes(memory.used), total: formatBytes(memory.total) })} />
      <LineChart
        ariaLabel={t("RAM-Belegung")}
        series={[
          { label: "RAM", color: "var(--dc-accent)", values: history.map((h) => pct(h.memory.used, h.memory.total)) },
        ]}
        max={100}
        slots={HISTORY_LENGTH}
        height={110}
        format={(v) => formatPercent(v)}
      />
      <div className="dc-details dc-details--row">
        <Detail label={t("Belegt")} value={formatBytes(memory.used)} />
        <Detail label={t("Frei")} value={formatBytes(memory.available)} />
        <Detail label={t("Gesamt")} value={formatBytes(memory.total)} />
      </div>
    </Card>
  );
}

// ── Netzwerk ─────────────────────────────────────────────────

function NetworkCard({ snap, history }: CardProps) {
  const { network } = snap;
  return (
    <Card title={t("Netzwerk")} icon={<Network />} className="dc-monitor__twothirds">
      <ChartLegend
        items={[
          { label: t("Download"), color: "var(--dc-chart-1)", value: formatRate(network.rxBps) },
          { label: t("Upload"), color: "var(--dc-chart-2)", value: formatRate(network.txBps) },
        ]}
      />
      <LineChart
        ariaLabel={t("Netzwerk")}
        series={[
          { label: t("Download"), color: "var(--dc-chart-1)", values: history.map((h) => h.network.rxBps) },
          { label: t("Upload"), color: "var(--dc-chart-2)", values: history.map((h) => h.network.txBps) },
        ]}
        slots={HISTORY_LENGTH}
        height={150}
        nice={niceBytes}
        format={formatRate}
      />
      <div className="dc-details dc-details--row">
        <Detail label={t("Empfangen (seit Messbeginn)")} value={formatBytes(network.rxSession)} />
        <Detail label={t("Gesendet (seit Messbeginn)")} value={formatBytes(network.txSession)} />
        <Detail label={t("PC läuft seit")} value={formatDuration(snap.uptimeSecs)} />
      </div>
    </Card>
  );
}

// ── Datenträger ──────────────────────────────────────────────

function DisksCard({ snap }: { snap: Snapshot }) {
  const disks = [...snap.disks].sort((a, b) => a.mount.localeCompare(b.mount));
  return (
    <Card title={t("Datenträger")} icon={<HardDrive />} className="dc-monitor__full">
      <div className="dc-disks">
        {disks.map((d) => {
          const used = d.total - d.available;
          return (
            <div key={d.mount} className="dc-disk">
              <div className="dc-disk__name">
                {d.removable ? <Usb /> : <HardDrive />}
                <div>
                  <b>{d.mount.replace(/\\$/, "")}</b>
                  <span>
                    {d.label || t("Lokaler Datenträger")} · {d.kind === "Unbekannt" ? (d.removable ? t("Wechseldatenträger") : t("Typ unbekannt")) : d.kind}
                  </span>
                </div>
              </div>
              <Meter
                percent={pct(used, d.total)}
                label={t("{available} frei", { available: formatBytes(d.available) })}
                value={`${formatBytes(used)} / ${formatBytes(d.total)}`}
              />
              <div className="dc-disk__io">
                <span>
                  {tj("Lesen <b>{readBps}</b>", { readBps: formatRate(d.readBps) })}
                </span>
                <span>
                  {tj("Schreiben <b>{writeBps}</b>", { writeBps: formatRate(d.writeBps) })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
