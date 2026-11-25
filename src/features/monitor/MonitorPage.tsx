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

const pct = (used: number | null | undefined, total: number | null | undefined) =>
  used != null && total ? (used / total) * 100 : null;

type MonitorTab = "hardware" | "processes";

const DESCRIPTION: Record<MonitorTab, string> = {
  hardware: "Echte Live-Werte deiner Hardware. Gemessen wird nur, solange diese Seite geöffnet ist.",
  processes: "Was gerade auf deinem PC läuft – hängende Programme lassen sich hier beenden. Gemessen wird nur, solange dieser Reiter offen ist.",
};

export function MonitorPage() {
  const [tab, setTab] = useState<MonitorTab>("hardware");
  const tabs = (
    <div className="dc-segmented dc-monitor__tabs" role="tablist" aria-label="Ansicht">
      <button role="tab" aria-selected={tab === "hardware"} className={tab === "hardware" ? "is-active" : undefined} onClick={() => setTab("hardware")}>
        <Activity /> Hardware
      </button>
      <button role="tab" aria-selected={tab === "processes"} className={tab === "processes" ? "is-active" : undefined} onClick={() => setTab("processes")}>
        <ListTree /> Prozesse
      </button>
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
        eyebrow="System"
        title="PC Monitor"
        description={DESCRIPTION.hardware}
        actions={
          latest && (
            <span className="dc-live">
              <span className="dc-live__dot" /> Live · 1 s
            </span>
          )
        }
      />
      {tabs}

      {!isTauri() ? (
        <EmptyState icon={<Activity />} title="Nur in der App verfügbar" text="Hardwarewerte können nur in DARKCORE selbst gemessen werden." />
      ) : error ? (
        <EmptyState icon={<Activity />} title="Messung nicht möglich" text={error} />
      ) : !latest ? (
        <div className="dc-monitor__starting">
          <Loader2 className="dc-spin" /> Messung startet …
        </div>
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
          Nicht verfügbar {missing && <Info />}
        </span>
      )}
    </div>
  );
}

// ── CPU ──────────────────────────────────────────────────────

const CPU_TEMP_HINT =
  "Windows stellt die CPU-Temperatur nicht ohne Zusatzsoftware bereit. Anleitung und Download: Einstellungen → CPU-Temperatur (LibreHardwareMonitor).";

function CpuCard({ snap, history }: CardProps) {
  const { cpu } = snap;
  return (
    <Card title="Prozessor" icon={<Cpu />} className="dc-monitor__half">
      <div className="dc-monitor__top">
        <BigStat value={formatPercent(cpu.usage)} label="Auslastung" sub={cpu.model} />
        <div className="dc-details">
          <Detail label="Takt" value={cpu.clockMhz != null ? formatMhz(cpu.clockMhz) : null} missing="Leistungszähler nicht verfügbar" />
          <Detail
            label="Temperatur"
            value={cpu.temperature != null ? formatTemp(cpu.temperature) : null}
            missing={CPU_TEMP_HINT}
          />
          <Detail
            label="Kerne / Threads"
            value={`${cpu.physicalCores ?? "—"} / ${cpu.threads}`}
          />
          <Detail label="Basistakt" value={cpu.baseClockMhz != null ? formatMhz(cpu.baseClockMhz) : null} />
        </div>
      </div>
      <LineChart
        ariaLabel="CPU-Auslastung"
        series={[{ label: "CPU", color: "var(--dc-accent)", values: history.map((h) => h.cpu.usage) }]}
        max={100}
        slots={HISTORY_LENGTH}
        format={(v) => formatPercent(v)}
      />
      <div className="dc-cores" aria-label="Auslastung je Thread">
        {cpu.perCore.map((v, i) => (
          <div key={i} className="dc-core" title={`Thread ${i + 1}: ${formatPercent(v)}`}>
            <div className="dc-core__bar">
              <div className="dc-core__fill" style={{ height: `${v}%` }} />
            </div>
            <span>{i + 1}</span>
          </div>
        ))}
      </div>
      {cpu.temperatureSource && <p className="dc-monitor__source">Temperatur über {cpu.temperatureSource}</p>}
    </Card>
  );
}

// ── GPU ──────────────────────────────────────────────────────

function GpuCard({ snap, history }: CardProps) {
  const { gpu } = snap;
  if (!gpu) {
    return (
      <Card title="Grafikkarte" icon={<Gpu />} className="dc-monitor__half">
        <EmptyState compact icon={<Gpu />} title="Keine Grafikkarte erkannt" text="Windows meldet keine messbare Grafikkarte." />
      </Card>
    );
  }
  const nvidiaOnly = gpu.source === "nvml" ? undefined : "Nur bei NVIDIA-Grafikkarten verfügbar";
  return (
    <Card title="Grafikkarte" icon={<Gpu />} className="dc-monitor__half">
      <div className="dc-monitor__top">
        <BigStat value={formatPercent(gpu.usage)} label="Auslastung" sub={gpu.name} />
        <div className="dc-details">
          <Detail label="Temperatur" value={gpu.temperature != null ? formatTemp(gpu.temperature) : null} missing={nvidiaOnly} />
          <Detail label="Chip-Takt" value={gpu.coreClockMhz != null ? formatMhz(gpu.coreClockMhz) : null} missing={nvidiaOnly} />
          <Detail label="Speichertakt" value={gpu.memoryClockMhz != null ? formatMhz(gpu.memoryClockMhz) : null} missing={nvidiaOnly} />
          <Detail
            label="Leistung"
            value={gpu.powerWatts != null ? `${Math.round(gpu.powerWatts)} W` : null}
            missing={nvidiaOnly ?? "Diese Karte meldet keinen Stromverbrauch"}
          />
          <Detail
            label="Lüfter"
            value={gpu.fanPercent != null ? formatPercent(gpu.fanPercent) : null}
            missing={nvidiaOnly ?? "Diese Karte meldet keine Lüfterdrehzahl"}
          />
        </div>
      </div>
      <LineChart
        ariaLabel="GPU-Auslastung"
        series={[{ label: "GPU", color: "var(--dc-accent)", values: history.map((h) => h.gpu?.usage ?? null) }]}
        max={100}
        slots={HISTORY_LENGTH}
        format={(v) => formatPercent(v)}
      />
      <Meter
        label="Grafikspeicher (VRAM)"
        percent={pct(gpu.vramUsed, gpu.vramTotal)}
        value={gpu.vramUsed != null ? `${formatBytes(gpu.vramUsed)} / ${formatBytes(gpu.vramTotal)}` : "—"}
      />
      {gpu.source === "windows" && (
        <p className="dc-monitor__source">Werte über Windows (herstellerunabhängig). Detailwerte gibt es bei NVIDIA-Karten.</p>
      )}
    </Card>
  );
}

// ── Arbeitsspeicher ──────────────────────────────────────────

function MemoryCard({ snap, history }: CardProps) {
  const { memory } = snap;
  const used = pct(memory.used, memory.total);
  return (
    <Card title="Arbeitsspeicher" icon={<MemoryStick />} className="dc-monitor__third">
      <BigStat value={formatPercent(used)} label="belegt" sub={`${formatBytes(memory.used)} von ${formatBytes(memory.total)}`} />
      <LineChart
        ariaLabel="RAM-Belegung"
        series={[
          { label: "RAM", color: "var(--dc-accent)", values: history.map((h) => pct(h.memory.used, h.memory.total)) },
        ]}
        max={100}
        slots={HISTORY_LENGTH}
        height={110}
        format={(v) => formatPercent(v)}
      />
      <div className="dc-details dc-details--row">
        <Detail label="Belegt" value={formatBytes(memory.used)} />
        <Detail label="Frei" value={formatBytes(memory.available)} />
        <Detail label="Gesamt" value={formatBytes(memory.total)} />
      </div>
    </Card>
  );
}

// ── Netzwerk ─────────────────────────────────────────────────

function NetworkCard({ snap, history }: CardProps) {
  const { network } = snap;
  return (
    <Card title="Netzwerk" icon={<Network />} className="dc-monitor__twothirds">
      <ChartLegend
        items={[
          { label: "Download", color: "var(--dc-chart-1)", value: formatRate(network.rxBps) },
          { label: "Upload", color: "var(--dc-chart-2)", value: formatRate(network.txBps) },
        ]}
      />
      <LineChart
        ariaLabel="Netzwerk"
        series={[
          { label: "Download", color: "var(--dc-chart-1)", values: history.map((h) => h.network.rxBps) },
          { label: "Upload", color: "var(--dc-chart-2)", values: history.map((h) => h.network.txBps) },
        ]}
        slots={HISTORY_LENGTH}
        height={150}
        nice={niceBytes}
        format={formatRate}
      />
      <div className="dc-details dc-details--row">
        <Detail label="Empfangen (seit Messbeginn)" value={formatBytes(network.rxSession)} />
        <Detail label="Gesendet (seit Messbeginn)" value={formatBytes(network.txSession)} />
        <Detail label="PC läuft seit" value={formatDuration(snap.uptimeSecs)} />
      </div>
    </Card>
  );
}

// ── Datenträger ──────────────────────────────────────────────

function DisksCard({ snap }: { snap: Snapshot }) {
  const disks = [...snap.disks].sort((a, b) => a.mount.localeCompare(b.mount));
  return (
    <Card title="Datenträger" icon={<HardDrive />} className="dc-monitor__full">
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
                    {d.label || "Lokaler Datenträger"} · {d.kind === "Unbekannt" ? (d.removable ? "Wechseldatenträger" : "Typ unbekannt") : d.kind}
                  </span>
                </div>
              </div>
              <Meter
                percent={pct(used, d.total)}
                label={`${formatBytes(d.available)} frei`}
                value={`${formatBytes(used)} / ${formatBytes(d.total)}`}
              />
              <div className="dc-disk__io">
                <span>
                  Lesen <b>{formatRate(d.readBps)}</b>
                </span>
                <span>
                  Schreiben <b>{formatRate(d.writeBps)}</b>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
