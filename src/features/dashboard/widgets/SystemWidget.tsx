import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Meter } from "../../../components/charts";
import { isTauri } from "../../../lib/api";
import { formatBytes, formatPercent, formatTemp } from "../../../lib/format";
import { useMonitor } from "../../../lib/store/monitor";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

/** Kompakte Live-Auslastung für das Dashboard (misst nur, solange das Dashboard sichtbar ist). */
export function SystemWidget({ options }: WidgetProps) {
  const temps = options.temps !== "0";
  const { latest, error } = useMonitor();

  if (!isTauri() || error) {
    return <p className="dc-text-secondary dc-syswidget__msg">{error ?? t("Nur in der App verfügbar.")}</p>;
  }
  if (!latest) {
    return (
      <p className="dc-text-secondary dc-syswidget__msg">
        <Loader2 className="dc-spin" /> {t("Messung startet …")}</p>
    );
  }

  const { cpu, gpu, memory } = latest;
  const ramPct = memory.total ? (memory.used / memory.total) * 100 : null;

  return (
    <Link to="/monitor" className="dc-syswidget" title={t("Zum PC Monitor")}>
      <Meter
        size="sm"
        label={temps && cpu.temperature != null ? `CPU · ${formatTemp(cpu.temperature)}` : "CPU"}
        percent={cpu.usage}
        value={formatPercent(cpu.usage)}
      />
      {options.gpu !== "0" && (
        <Meter
          size="sm"
          label={temps && gpu?.temperature != null ? `GPU · ${formatTemp(gpu.temperature)}` : "GPU"}
          percent={gpu?.usage ?? null}
          value={formatPercent(gpu?.usage)}
        />
      )}
      {options.ram !== "0" && (
        <Meter size="sm" label={`RAM · ${formatBytes(memory.used)}`} percent={ramPct} value={formatPercent(ramPct)} />
      )}
    </Link>
  );
}
