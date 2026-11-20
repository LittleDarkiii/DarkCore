import { Timer } from "lucide-react";
import { EmptyState } from "../../../components/ui";

// Datenquelle (play_sessions) entsteht in Phase 5. Bis dahin: ehrlicher Leerzustand.
export function PlaytimeWidget() {
  return (
    <EmptyState
      compact
      icon={<Timer />}
      title="Noch keine Spielzeit erfasst"
      text="Die Erfassung startet mit den Statistiken in Phase 5."
    />
  );
}
