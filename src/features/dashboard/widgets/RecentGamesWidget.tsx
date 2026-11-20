import { useNavigate } from "react-router-dom";
import { Gamepad2, Plus } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";

// Wird in Phase 3 mit der Spielebibliothek verbunden.
export function RecentGamesWidget() {
  const navigate = useNavigate();
  return (
    <EmptyState
      icon={<Gamepad2 />}
      title="Noch keine Spiele gespielt"
      text="Füge deine Spiele in My Games hinzu und starte sie direkt aus DARKCORE."
      action={
        <Button size="sm" icon={<Plus />} onClick={() => navigate("/games")}>
          Spiel hinzufügen
        </Button>
      }
    />
  );
}
