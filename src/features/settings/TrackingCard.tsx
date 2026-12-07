// Einstellungen → Spielzeit-Erfassung: Ein/Aus + transparente Erklärung, was passiert.
import { Timer } from "lucide-react";
import { Card, Toggle } from "../../components/ui";
import { isTauri } from "../../lib/api";
import { useTracker } from "../../lib/store/tracker";
import { t } from "../../lib/i18n";

export function TrackingCard() {
  const { status, setEnabled } = useTracker();
  return (
    <Card title={t("Spielzeit-Erfassung")} icon={<Timer />} className="dc-settings__wide">
      <div className="dc-tracking">
        <Toggle
          checked={status.enabled}
          onChange={(v) => void setEnabled(v)}
          label={status.enabled ? t("Automatische Erfassung ist an") : t("Automatische Erfassung ist aus")}
          disabled={!isTauri()}
        />
        <ul className="dc-tracking__facts">
          <li>{t("DARKCORE prüft alle 15 Sekunden, ob ein Spiel aus deiner Bibliothek läuft.")}</li>
          <li>{t("Gespeichert wird nur, welches deiner Spiele wann lief – keine anderen Programme.")}</li>
          <li>{t("Alles bleibt lokal auf deinem PC. Sitzungen unter 1 Minute werden verworfen.")}</li>
        </ul>
      </div>
    </Card>
  );
}
