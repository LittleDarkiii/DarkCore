// Spielzeit-Erfassung pro Spiel: Schalter (Spielprofil) und Abfrage beim Ausschalten,
// ob die bisher erfasste Zeit mitgelöscht werden soll (z. B. 500 Stunden Wallpaper Engine).
import { useState } from "react";
import { Button, Modal, Toggle } from "../../components/ui";
import { formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import type { Game } from "../../lib/types";

export function TrackingSwitch({ game, totalSecs }: { game: Game; totalSecs: number }) {
  const setTracking = useGames((s) => s.setTracking);
  const [asking, setAsking] = useState(false);

  const change = (on: boolean) => {
    if (!on && totalSecs > 0) return setAsking(true);
    void setTracking(game.id, on).then(() => useTracker.getState().bump());
  };

  return (
    <>
      <Toggle checked={game.track} onChange={change} label={t("Spielzeit für dieses Spiel erfassen")} />
      <TrackingOffDialog game={game} totalSecs={totalSecs} open={asking} onClose={() => setAsking(false)} />
    </>
  );
}

/** Ausschalten – mit der Wahl, die bisher erfasste Spielzeit zu behalten oder zu löschen. */
export function TrackingOffDialog({ game, totalSecs, open, onClose }: { game: Game; totalSecs: number; open: boolean; onClose: () => void }) {
  const setTracking = useGames((s) => s.setTracking);
  const [busy, setBusy] = useState(false);

  const off = async (deleteSessions: boolean) => {
    setBusy(true);
    try {
      const deleted = await setTracking(game.id, false, deleteSessions);
      useTracker.getState().bump();
      toast.success(
        deleteSessions
          ? tp(deleted, "Erfassung aus · {n} Sitzung gelöscht", "Erfassung aus · {n} Sitzungen gelöscht")
          : t("Erfassung für {name} ist aus", { name: game.name }),
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={t("Erfassung für {name} ausschalten", { name: game.name })}
      onClose={onClose}
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("Abbrechen")}
          </Button>
          <Button variant="secondary" onClick={() => void off(false)} disabled={busy}>
            {t("Nur ausschalten")}
          </Button>
          <Button onClick={() => void off(true)} disabled={busy}>
            {t("Ausschalten und Zeit löschen")}
          </Button>
        </>
      }
    >
      <p className="dc-text-secondary">
        {t("DARKCORE erfasst {name} ab jetzt nicht mehr. Bisher erfasst: {time}.", { name: game.name, time: formatPlaytime(totalSecs) })}
      </p>
      <p className="dc-text-secondary">
        {t("Ist das kein Spiel (z. B. Wallpaper Engine), lösche die bisherige Zeit – sonst verfälscht sie weiterhin deine Statistiken. Das Löschen lässt sich nicht rückgängig machen.")}
      </p>
    </Modal>
  );
}
