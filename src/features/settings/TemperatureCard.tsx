// Einstellungen → CPU-Temperatur: Hinweis, Link und Status zu LibreHardwareMonitor.
// DARKCORE installiert ihn bewusst NICHT mit: Er braucht Administratorrechte und einen Kernel-Treiber
// (Sicherheit, Anti-Cheat). Läuft er, liest DARKCORE die Temperatur automatisch.
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, Thermometer, TriangleAlert } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import { t, tj } from "../../lib/i18n";

type Status = { source: string | null; temperature: number | null } | null;

export function TemperatureCard() {
  const [status, setStatus] = useState<Status>(null);
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    if (!isTauri()) return;
    setChecking(true);
    try {
      setStatus(await api.temperatureStatus());
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  const ok = status?.source && status.temperature != null;
  const noSensor = status?.source && status.temperature == null;

  return (
    <Card
      title={t("CPU-Temperatur")}
      icon={<Thermometer />}
      action={
        <Button size="sm" variant="ghost" icon={checking ? <Loader2 className="dc-spin" /> : <RefreshCw />} onClick={() => void check()} disabled={checking || !isTauri()}>
          {t("Erneut prüfen")}</Button>
      }
    >
      <div className={ok ? "dc-temp__status is-ok" : "dc-temp__status is-warn"} role="status">
        {checking && !status ? (
          <>
            <Loader2 className="dc-spin" /> {t("Prüfe …")}</>
        ) : ok ? (
          <>
            <CheckCircle2 /> {status.source} {" "}{t("erkannt – CPU")}{" "}{status.temperature!.toFixed(0)} °C
          </>
        ) : noSensor ? (
          <>
            <TriangleAlert /> {status.source} {" "}{t("läuft, liefert aber keine CPU-Temperatur. Bitte als Administrator starten (siehe Schritt 2).")}</>
        ) : (
          <>
            <TriangleAlert /> {t("LibreHardwareMonitor nicht gefunden – CPU-Temperatur ist nicht messbar. Läuft er schon? Dann fehlt Schritt 3 (Remote Web Server).")}</>
        )}
      </div>

      <p className="dc-studio__hint">
        {tj("Windows gibt die CPU-Temperatur nur über einen Hardware-Treiber heraus. Das kostenlose Programm <b>LibreHardwareMonitor</b> (Open Source) liest sie aus; DARKCORE übernimmt den Wert dann automatisch – für PC Monitor, Systemwächter und Leistung.")}</p>
      <ol className="dc-temp__steps">
        <li>
          {tj("Herunterladen und die ZIP-Datei in einen Ordner entpacken, z. B. <code>C:\\Programme\\LibreHardwareMonitor</code>.")}</li>
        <li>
          {tj("<b>LibreHardwareMonitor.exe</b> mit Rechtsklick → <b>Als Administrator ausführen</b> starten.")}</li>
        <li>
          {tj("Im Menü <b>Options → Remote Web Server</b> auf <b>Run</b> klicken – darüber gibt LibreHardwareMonitor (ab Version 0.9.5) die Werte an DARKCORE weiter. Fragt die Windows-Firewall nach, <b>nicht zulassen</b>: DARKCORE liest nur auf diesem PC.")}</li>
        <li>
          {tj("Damit es dauerhaft läuft: im Menü <b>Options</b> die Punkte <b>Start Minimized</b>, <b>Minimize To Tray</b>, <b>Minimize On Close</b> und <b>Run On Windows Startup</b> anhaken.")}</li>
        <li>{t("Hier auf „Erneut prüfen“ klicken.")}</li>
      </ol>
      <div className="dc-temp__actions">
        <Button icon={<ExternalLink />} onClick={() => void api.openLhmDownload().catch((e) => toast.error(errorText(e)))} disabled={!isTauri()}>
          {t("LibreHardwareMonitor herunterladen")}</Button>
      </div>
      <p className="dc-temp__note">
        {t("DARKCORE installiert LibreHardwareMonitor bewusst nicht mit: Er braucht Administratorrechte und einen Kernel-Treiber. Manche Anti-Cheat-Systeme reagieren empfindlich auf solche Treiber – falls ein Spiel meckert, LibreHardwareMonitor vorher schließen.")}</p>
    </Card>
  );
}
