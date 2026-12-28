// Badge eines Erfolgs: Sechseck in der Farbe der Stufe mit dem Symbol des Bereichs.
import { Album, Atom, BadgeCheck, Boxes, CalendarCheck, CalendarClock, CalendarDays, CalendarHeart, CalendarRange, CircleQuestionMark, Clapperboard, Clock, Compass, Coffee, Disc3, Flame, Gamepad2, Gem, Ghost, Hash, HeartHandshake, Headphones, Headset, HelpCircle, Heart, History, Hourglass, Joystick, Keyboard, Library, ListChecks, ListMusic, Mic, Moon, Mountain, Music, PartyPopper, Puzzle, Repeat, Rocket, Shapes, Skull, Sparkles, Speaker, Sprout, Sunrise, Swords, TreePine, Trophy, Undo2, Users, Workflow, type LucideIcon } from "lucide-react";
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
  genres: Shapes,
  fresh: Sprout,
  long: Mountain,
  days: CalendarDays,
  weeks: CalendarRange,
  weekend: Coffee,
  afterwork: CalendarClock,
  loyal: HeartHandshake,
  rediscover: Undo2,
  library: Boxes,
  perfect: Gem,
  musicDays: Speaker,
  musicMonths: Heart,
  albums: Album,
  songs: ListMusic,
  appDays: Atom,
  areas: Compass,
  collection: Trophy,
  quiz: CircleQuestionMark,
  quizPerfect: Sparkles,
  tasks: ListChecks,
  command: Workflow,
  mods: Puzzle,
  wishes: Joystick,
};

/** Eigenes Symbol einzelner Erfolge, gilt erst nach dem Freischalten. Farben dazu: badgeColors in achievements.ts */
const OWN_ICONS: Record<string, LucideIcon> = {
  "hidden-1": Moon,
  "hidden-2": Sunrise,
  "hidden-3": Swords,
  "hidden-4": Shapes,
  "hidden-5": TreePine,
  "hidden-6": PartyPopper,
  "hidden-7": Ghost,
  "hidden-8": Skull,
  "hidden-9": History,
  "hidden-10": Clock,
  "hidden-11": Hash,
  "hidden-12": Clapperboard,
  "music-hidden-1": Repeat,
  "music-hidden-2": Moon,
  "music-hidden-3": Heart,
  "music-hidden-4": Speaker,
  "app-hidden-1": Atom,
  "app-hidden-2": Keyboard,
  "app-hidden-3": Compass,
};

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
      className={`dc-badge is-${tier}${locked ? " is-locked" : ""}`}
      style={{ width: size, height: size, ...(locked ? {} : { background: `linear-gradient(160deg, ${light}, ${dark})` }) }}
      aria-hidden
    >
      <Icon />
    </span>
  );
}
