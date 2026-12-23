// Animation beim Freischalten. Erscheint nur, wenn DARKCORE sichtbar ist und kein Spiel läuft –
// während des Spiels wartet sie. Viele auf einmal (z. B. nach dem ersten Start) ergeben eine Zusammenfassung.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "../../lib/i18n";
import { useAchievements } from "../../lib/store/achievements";
import { useSetting, useSettings } from "../../lib/store/settings";
import { visibleAchievements } from "./achievements";
import { useTracker } from "../../lib/store/tracker";
import type { Achievement } from "../../lib/types";
import { AchievementBadge } from "./AchievementBadge";

const SHOW_MS = 5000;
const SUMMARY_FROM = 4;

export function AchievementUnlock() {
  const navigate = useNavigate();
  const list = useAchievements((s) => s.list);
  const preview = useAchievements((s) => s.preview);
  const markSeen = useAchievements((s) => s.markSeen);
  const playing = useTracker((s) => s.status.running.length > 0);
  const enabled = useSetting("notify.achievements", "1") !== "0";
  const values = useSettings((s) => s.values);
  const [shown, setShown] = useState<Achievement[] | null>(null);
  const [visible, setVisible] = useState(document.visibilityState === "visible");

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!preview) return;
    setShown(preview);
    useAchievements.setState({ preview: null });
  }, [preview]);

  useEffect(() => {
    if (shown || playing || !visible) return;
    const unseen = list?.filter((a) => a.unlockedAt && !a.seen) ?? [];
    // Musik-Erfolge bei ausgeschaltetem Musik-Modul still als gesehen markieren
    const allowed = new Set(visibleAchievements(unseen, values).map((a) => a.id));
    const silent = unseen.filter((a) => !allowed.has(a.id));
    if (silent.length) markSeen(silent.map((a) => a.id));
    const fresh = unseen.filter((a) => allowed.has(a.id));
    if (!fresh.length) return;
    const batch = fresh.length >= SUMMARY_FROM || !enabled ? fresh : fresh.slice(0, 1);
    if (enabled) setShown(batch);
    markSeen(batch.map((a) => a.id));
  }, [list, playing, visible, shown, enabled, markSeen, values]);

  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(() => setShown(null), SHOW_MS);
    return () => window.clearTimeout(id);
  }, [shown]);

  if (!shown) return null;
  const first = shown[0]!;
  const many = shown.length > 1;
  return (
    <button
      key={first.id}
      className="dc-unlock"
      onClick={() => {
        setShown(null);
        navigate("/achievements");
      }}
    >
      <span className="dc-unlock__badges">
        {shown.slice(0, 3).map((a) => (
          <AchievementBadge key={a.id} id={a.id} category={a.category} tier={a.tier} size={52} />
        ))}
      </span>
      <span className="dc-unlock__text" role="status">
        <small>{many ? t("Erfolge freigeschaltet") : t("Erfolg freigeschaltet")}</small>
        <b>{many ? t("{n} neue Erfolge", { n: shown.length }) : first.name}</b>
        <span>{many ? t("Klicke, um sie anzusehen") : first.description}</span>
      </span>
    </button>
  );
}
