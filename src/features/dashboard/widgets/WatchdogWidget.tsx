// Widget „Systemwächter“: aktuelle Temperaturen gegen die Grenzwerte und die letzte Warnung.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { api, isTauri } from "../../../lib/api";
import { formatRelative, formatTemp } from "../../../lib/format";
import { useMonitor } from "../../../lib/store/monitor";
import type { NotificationEntry, WatchdogRules } from "../../../lib/types";
import { t } from "../../../lib/i18n";

export function WatchdogWidget() {
  const { latest } = useMonitor();
  const [rules, setRules] = useState<WatchdogRules | null>(null);
  const [last, setLast] = useState<NotificationEntry | null | undefined>(undefined);

  useEffect(() => {
    if (!isTauri()) return;
    api.watchdogGetRules().then(setRules).catch(() => undefined);
    api
      .listNotifications("watchdog", 1)
      .then((l) => setLast(l[0] ?? null))
      .catch(() => setLast(null));
  }, []);

  const cpu = latest?.cpu.temperature ?? null;
  const gpu = latest?.gpu?.temperature ?? null;
  const hot =
    (rules?.cpuTemp.enabled && cpu != null && cpu >= rules.cpuTemp.threshold) ||
    (rules?.gpuTemp.enabled && gpu != null && gpu >= rules.gpuTemp.threshold);
  const recent = last && Date.now() - Date.parse(last.createdAt) < 24 * 3_600_000;

  return (
    <Link to="/watchdog" className={hot ? "dc-wdwidget is-hot" : "dc-wdwidget"} title={t("Zum Systemwächter")}>
      <div className="dc-wdwidget__status">
        {hot ? <ShieldAlert /> : <ShieldCheck />}
        <b>{hot ? t("Zu heiß!") : t("Alles im grünen Bereich")}</b>
      </div>
      <div className="dc-wdwidget__temps">
        <span>
          CPU <b>{cpu != null ? formatTemp(cpu) : "–"}</b>
          {rules && <small> / {rules.cpuTemp.threshold} °C</small>}
        </span>
        <span>
          GPU <b>{gpu != null ? formatTemp(gpu) : "–"}</b>
          {rules && <small> / {rules.gpuTemp.threshold} °C</small>}
        </span>
      </div>
      <p className="dc-wdwidget__last">
        {last === undefined ? "" : last ? (
          <>
            {t("Letzte Warnung")}{" "}{formatRelative(last.createdAt)}: <span className={recent ? "is-recent" : undefined}>{last.title.replace(/^Systemwächter · /, "")}</span>
          </>
        ) : (
          t("Noch keine Warnung")
        )}
      </p>
    </Link>
  );
}
