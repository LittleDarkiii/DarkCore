// Spielzeit von Hand eintragen (z. B. wenn die automatische Erfassung aus war oder auf einem anderen PC gespielt wurde).
import { useEffect, useState } from "react";
import { Button, Field, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import { t } from "../../lib/i18n";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Spiel vorauswählen (z. B. auf der Profilseite) */
  gameId?: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function ManualSessionDialog({ open, onClose, gameId }: Props) {
  const games = useGames((s) => s.games);
  const bump = useTracker((s) => s.bump);
  const [game, setGame] = useState<number | "">("");
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState("18:00");
  const [hours, setHours] = useState(1);
  const [minutes, setMinutes] = useState(0);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Nur beim Öffnen zurücksetzen (nicht, wenn sich die Bibliothek im Hintergrund aktualisiert).
    if (!open) return;
    setGame(gameId ?? useGames.getState().games[0]?.id ?? "");
    setDate(todayStr());
    setTime("18:00");
    setHours(1);
    setMinutes(0);
    setNote("");
  }, [open, gameId]);

  const duration = hours * 60 + minutes;

  async function save() {
    if (game === "") return;
    // Datum + Uhrzeit sind lokale Zeit → als UTC-Zeitpunkt ans Backend
    const start = new Date(`${date}T${time}:00`);
    if (Number.isNaN(start.getTime())) {
      toast.error(t("Bitte ein gültiges Datum und eine Uhrzeit angeben"));
      return;
    }
    setSaving(true);
    try {
      await api.addManualSession(game, start.toISOString(), duration, note);
      toast.success(t("Spielzeit eingetragen"));
      bump();
      void useGames.getState().load();
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title={t("Spielzeit eintragen")}
      onClose={onClose}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}</Button>
          <Button onClick={() => void save()} disabled={saving || game === "" || duration < 1}>
            {t("Eintragen")}</Button>
        </>
      }
    >
      {games.length === 0 ? (
        <p className="dc-text-secondary">{t("Füge zuerst ein Spiel in My Games hinzu.")}</p>
      ) : (
        <div className="dc-manual">
          <Field label={t("Spiel")} required>
            <select className="dc-input" value={game} onChange={(e) => setGame(Number(e.target.value))}>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="dc-manual__row">
            <Field label={t("Datum")} required>
              <input className="dc-input" type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={t("Beginn")} required>
              <input className="dc-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <div className="dc-manual__row">
            <Field label={t("Stunden")}>
              <input
                className="dc-input"
                type="number"
                min={0}
                max={24}
                value={hours}
                onChange={(e) => setHours(Math.max(0, Math.min(24, Number(e.target.value) || 0)))}
              />
            </Field>
            <Field label={t("Minuten")}>
              <input
                className="dc-input"
                type="number"
                min={0}
                max={59}
                step={5}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
              />
            </Field>
          </div>
          <Field label={t("Notiz")} hint={t("Optional, z. B. „Ranked mit Freunden“")}>
            <input className="dc-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  );
}
