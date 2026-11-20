import { Star } from "lucide-react";
import { EmptyState } from "../../../components/ui";

// Wird in Phase 3 mit den Favoriten der Spielebibliothek verbunden.
export function FavoritesWidget() {
  return (
    <EmptyState
      icon={<Star />}
      title="Keine Favoriten"
      text="Markiere Spiele in My Games mit einem Stern, damit sie hier erscheinen."
    />
  );
}
