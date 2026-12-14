// Einstellungen → Spielzeit-Erfassung: Ein/Aus + transparente Erklärung, was passiert.
import { EyeOff, Timer } from "lucide-react";
import { Button, Card, Toggle } from "../../components/ui";
import { useGames } from "../../lib/store/games";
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
          <li>{t("Programme, die keine Spiele sind (z. B. Wallpaper Engine), kannst du im Spielprofil von der Erfassung ausnehmen.")}</li>
        </ul>
      </div>
      <Excluded />
    </Card>
  );
}

/** Spiele, deren Erfassung ausgeschaltet ist – mit Möglichkeit zum Wiedereinschalten. */
function Excluded() {
  const games = useGames((s) => s.games).filter((g) => !g.track);
  const setTracking = useGames((s) => s.setTracking);
  if (!games.length) return null;
  return (
    <div className="dc-tracking__excluded">
      <div className="dc-settings__sub">
        <EyeOff /> {t("Nicht erfasst")}</div>
      <ul>
        {games.map((g) => (
          <li key={g.id}>
            <span>{g.name}</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void setTracking(g.id, true).then(() => useTracker.getState().bump())}
            >
              {t("Wieder erfassen")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
