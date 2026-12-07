// Einstellungen: Über DARKCORE & Updates.
import { useEffect, useState } from "react";
import { Download, Info, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button, Card, Field, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { isBusy, useUpdates } from "../../lib/store/updates";
import type { AppInfo } from "../../lib/types";
import { LOCALE, t, tj } from "../../lib/i18n";

export const UPDATE_AUTO_SETTING = "update.auto";

export function UpdateCard() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const auto = useSetting(UPDATE_AUTO_SETTING, "1") !== "0";
  const set = useSettings((s) => s.set);
  const { status, update, progress, error, lastChecked, checkNow, install } = useUpdates();
  const busy = isBusy(status);

  useEffect(() => {
    if (isTauri()) api.appInfo().then(setInfo).catch(() => undefined);
  }, []);

  const percent = progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : 0;

  return (
    <Card title={t("Über DARKCORE & Updates")} icon={<Info />}>
      <dl className="dc-kv">
        <dt>{t("Version")}</dt>
        <dd>{info?.version ?? "—"}</dd>
        <dt>{t("Plattform")}</dt>
        <dd>{info?.platform ?? "—"}</dd>
        <dt>{t("Datenschutz")}</dt>
        <dd>{t("Alle Daten bleiben lokal. Kein Konto, keine Telemetrie. Für Updates wird nur die Versionsdatei von GitHub abgerufen.")}</dd>
      </dl>

      <Field label={t("Automatisch nach Updates suchen")} hint={t("Prüft beim Start einmal, ob es eine neue Version gibt. Installiert wird nur nach deiner Zustimmung.")}>
        <Toggle checked={auto} onChange={(v) => void set(UPDATE_AUTO_SETTING, v ? "1" : "0")} label={t("Beim Start prüfen")} />
      </Field>

      <div className="dc-update">
        {status === "available" ? <Download /> : <ShieldCheck />}
        <div className="dc-update__body">
          <UpdateText />
          {status === "available" && update?.body && <p className="dc-update__notes">{update.body}</p>}
          {status === "downloading" && progress.total > 0 && (
            <div className="dc-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
              <div style={{ width: `${percent}%` }} />
            </div>
          )}
          {error && <p className="dc-update__error">{error}</p>}
          {lastChecked && !busy && (
            <p className="dc-muted">
              {t("Zuletzt geprüft: {value} Uhr", { value: new Date(lastChecked).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }) })}</p>
          )}
          <div className="dc-update__actions">
            {status === "available" ? (
              <Button icon={<Download />} onClick={() => void install()}>
                {t("Jetzt installieren")}</Button>
            ) : (
              <Button
                variant="secondary"
                icon={busy ? <Loader2 className="dc-spin" /> : <RefreshCw />}
                onClick={() => void checkNow()}
                disabled={busy || !isTauri()}
              >
                {t("Nach Updates suchen")}</Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Statuszeile des Updates. */
function UpdateText() {
  const { status, update, progress } = useUpdates();
  switch (status) {
    case "checking":
      return <p>{t("Suche nach Updates …")}</p>;
    case "none":
      return (
        <p>
          {tj("<b>DARKCORE ist aktuell.</b> Du hast die neueste Version.")}</p>
      );
    case "available":
      return (
        <p>
          {tj("<b>Version {version} ist verfügbar.</b> Vor der Installation wird automatisch ein Backup deiner Daten erstellt.", { version: update?.version })}</p>
      );
    case "backup":
      return (
        <p>
          {tj("<b>Backup wird erstellt …</b>")}
        </p>
      );
    case "downloading":
      return (
        <p>
          {tj("<b>Update wird geladen …</b> {value}", { value: progress.total > 0 ? t("{done} von {total}", { done: formatBytes(progress.done), total: formatBytes(progress.total) }) : formatBytes(progress.done) })}
        </p>
      );
    case "installing":
      return (
        <p>
          {tj("<b>Update wird installiert.</b> DARKCORE startet gleich neu.")}</p>
      );
    default:
      return (
        <p>
          {tj("<b>Updates</b> sind digital signiert und werden vor der Installation geprüft. Deine Daten bleiben erhalten.")}</p>
      );
  }
}
