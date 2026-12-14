import { Link } from "react-router-dom";
import { useStats } from "../../../lib/hooks/useStats";
import { t } from "../../../lib/i18n";
import { GoalsView } from "../../statistics/GoalsCard";
import "../../statistics/statistics.css";

/** Ziele & Serien im Dashboard (einstellen auf der Statistik-Seite). */
export function GoalsWidget() {
  const { stats } = useStats();
  if (!stats) return null;
  return (
    <Link to="/statistics" className="dc-goalswidget" title={t("Zu den Statistiken")}>
      <GoalsView stats={stats} compact />
    </Link>
  );
}
