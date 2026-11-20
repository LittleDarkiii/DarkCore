import { Link } from "react-router-dom";
import { navById } from "../../../app/navigation";

// Schnellzugriff auf die wichtigsten Bereiche.
// Eigene Schnellzugriffe (Ordner, Programme, Discord) kommen mit den Quick Tools in Phase 6.
const TARGETS = ["games", "launchers", "monitor", "statistics", "tools", "customization"];

export function QuickAccessWidget() {
  return (
    <div className="dc-quick">
      {TARGETS.map((id) => {
        const item = navById(id);
        return (
          <Link key={id} to={item.path} className="dc-quick__tile">
            <item.icon className="dc-quick__icon" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
