// Badge eines Erfolgs: Sechseck in der Farbe der Stufe mit dem Symbol des Bereichs.
import { BadgeCheck, CalendarCheck, CalendarHeart, Disc3, Flame, Gamepad2, Headphones, Headset, HelpCircle, Hourglass, Library, Mic, Music, PartyPopper, Rocket, Sparkles, TreePine, Users, type LucideIcon } from "lucide-react";
import type { AchievementCategory, AchievementTier } from "../../lib/types";
import { badgeColors } from "./achievements";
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
  musicTotal: Headphones,
  artist: Mic,
  album: Disc3,
  song: Music,
  artists: Users,
  musicStreak: CalendarHeart,
  musicGaming: Headset,
};

/** Eigenes Symbol einzelner Erfolge, gilt erst nach dem Freischalten. Farben dazu: badgeColors in achievements.ts */
const OWN_ICONS: Record<string, LucideIcon> = { "hidden-5": TreePine, "hidden-6": PartyPopper };

export function AchievementBadge({
  id,
  category,
  tier,
  locked,
  size = 56,
}: {
  /** Kennung des Erfolgs, für Erfolge mit eigenem Badge */
  id: string;
  category: AchievementCategory;
  tier: AchievementTier;
  locked?: boolean;
  size?: number;
}) {
  const Icon = locked && category === "hidden" ? HelpCircle : (OWN_ICONS[id] ?? ICONS[category]);
  const [light, dark] = badgeColors({ id, tier });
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
