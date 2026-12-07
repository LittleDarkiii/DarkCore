// Widget „Speicherplatz“: freier Platz je Laufwerk (Werte vom PC Monitor, nur solange das Dashboard offen ist).
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { isTauri } from "../../../lib/api";
import { formatBytes } from "../../../lib/format";
import { useMonitor } from "../../../lib/store/monitor";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

export function StorageWidget({ options }: WidgetProps) {
  const { latest, error } = useMonitor();
  if (!isTauri() || error) return <p className="dc-text-secondary">{error ?? t("Nur in der App verfügbar.")}</p>;
  if (!latest) {
    return (
      <p className="dc-text-secondary">
        <Loader2 className="dc-spin" /> {t("Messung startet …")}</p>
    );
  }
  const disks = latest.disks.filter((d) => d.total > 0 && (options.external === "1" || !d.removable));
  if (!disks.length) return <p className="dc-text-secondary">{t("Keine Laufwerke gefunden.")}</p>;
  return (
    <Link to="/monitor" className="dc-storage" title={t("Zum PC Monitor")}>
      {disks.map((d) => {
        const used = ((d.total - d.available) / d.total) * 100;
        const state = used >= 90 ? "is-crit" : used >= 75 ? "is-warn" : "";
        return (
          <div key={d.mount} className={`dc-storage__row ${state}`}>
            <span className="dc-storage__name">
              <b>{d.mount}</b> {d.label}
            </span>
            <span className="dc-storage__bar" aria-label={t("{value} % belegt", { value: used.toFixed(0) })}>
              <i style={{ width: `${used}%` }} />
            </span>
            <span className="dc-storage__free">{formatBytes(d.available)} frei</span>
          </div>
        );
      })}
    </Link>
  );
}
