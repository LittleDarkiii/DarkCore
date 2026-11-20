import { useNavigate } from "react-router-dom";
import { Activity } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";

// Live-Hardwarewerte kommen in Phase 4 (sysinfo + NVIDIA NVML). Keine Fantasiewerte bis dahin.
export function SystemWidget() {
  const navigate = useNavigate();
  return (
    <EmptyState
      compact
      icon={<Activity />}
      title="Live-Werte ab Phase 4"
      text="CPU, GPU, RAM und Netzwerk – echte Messwerte."
      action={
        <Button size="sm" variant="secondary" onClick={() => navigate("/monitor")}>
          PC Monitor
        </Button>
      }
    />
  );
}
