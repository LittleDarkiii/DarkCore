// Badge eines Erfolgs: Sechseck in der Farbe der Stufe mit dem Symbol des Bereichs.
import { BadgeCheck, CalendarCheck, Flame, Gamepad2, HelpCircle, Hourglass, Library, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import type { AchievementCategory, AchievementTier } from "../../lib/types";
import { TIER_COLORS } from "./achievements";
import "./achievements.css";

const ICONS: Record<AchievementCategory, LucideIcon> = {
  game: Gamepad2,
  total: Hourglass,
  games: Library,
  sessions: CalendarCheck,
  streak: Flame,
  launchers: Rocket,
  completed: BadgeCheck,
  hidden: Sparkles,
};

export function AchievementBadge({
  category,
  tier,
  locked,
  size = 56,
}: {
  category: AchievementCategory;
  tier: AchievementTier;
  locked?: boolean;
  size?: number;
}) {
  const Icon = locked && category === "hidden" ? HelpCircle : ICONS[category];
  const [light, dark] = TIER_COLORS[tier];
  return (
    <span
      className={locked ? "dc-badge is-locked" : "dc-badge"}
      style={{ width: size, height: size, ...(locked ? {} : { background: `linear-gradient(160deg, ${light}, ${dark})` }) }}
      aria-hidden
    >
      <Icon />
    </span>
  );
}
