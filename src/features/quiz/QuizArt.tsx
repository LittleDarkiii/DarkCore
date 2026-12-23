// Bilder im Quiz: selbst gezeichnete Motive, Flaggen und deine eigenen Cover. Nichts davon kommt aus dem Netz.
import { useMemo, useState } from "react";
import {
  Activity,
  Anchor,
  Anvil,
  Apple,
  Archive,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  Atom,
  Axe,
  Backpack,
  Banana,
  Bean,
  BedDouble,
  Beef,
  Biohazard,
  Blocks,
  Bomb,
  BookOpen,
  Bot,
  BowArrow,
  Brain,
  BriefcaseBusiness,
  Brush,
  Bug,
  Building,
  Building2,
  Bus,
  Cable,
  CakeSlice,
  CalendarDays,
  CarFront,
  Carrot,
  CaseUpper,
  Castle,
  Cctv,
  Check,
  Cherry,
  ChevronsDown,
  ChevronsUp,
  Circle,
  CircleAlert,
  CircleDashed,
  CircleDot,
  CircleGauge,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  Code,
  Cog,
  Coins,
  Compass,
  Construction,
  Cpu,
  CreditCard,
  Croissant,
  Crosshair,
  Crown,
  Dices,
  Disc3,
  Download,
  Droplets,
  Drumstick,
  Ear,
  Egg,
  Eye,
  EyeOff,
  Feather,
  Film,
  Fish,
  Flame,
  FlaskConical,
  Flower2,
  Footprints,
  Gamepad,
  Gamepad2,
  Gauge,
  Ghost,
  Gift,
  Globe,
  Guitar,
  Hammer,
  Handshake,
  HardDrive,
  HardHat,
  HeartPulse,
  Helicopter,
  HelpCircle,
  History,
  Hourglass,
  House,
  Joystick,
  Keyboard,
  Landmark,
  Leaf,
  Lightbulb,
  Link,
  Map,
  MapPin,
  MessageCircle,
  Mic,
  MicVocal,
  Monitor,
  MonitorSmartphone,
  MoonStar,
  Mountain,
  MountainSnow,
  Music,
  Orbit,
  Package,
  PartyPopper,
  PawPrint,
  PencilRuler,
  PiggyBank,
  Play,
  Radar,
  RefreshCw,
  Repeat,
  Rocket,
  Satellite,
  Scale,
  Scissors,
  Scroll,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Shirt,
  ShoppingCart,
  Shovel,
  Shrink,
  Skull,
  Slice,
  Snowflake,
  Soup,
  Spade,
  Sparkle,
  Sparkles,
  Spline,
  Split,
  Sprout,
  Square,
  Star,
  Store,
  Sun,
  SunMoon,
  Sunset,
  Swords,
  Ticket,
  Timer,
  Tractor,
  TreePalm,
  TreePine,
  Triangle,
  Trophy,
  Tv,
  User,
  UserRound,
  Users,
  UsersRound,
  Video,
  Volleyball,
  VolumeX,
  Waves,
  Wheat,
  Wifi,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { coverUrl } from "../../lib/api";
import { AchievementBadge } from "../achievements/AchievementBadge";
import type { Pic } from "./engine";
import { COLORS, FIXED, SPRITES } from "./sprites";

export const ICONS: Record<string, LucideIcon> = {
  Activity,
  Anchor,
  Anvil,
  Apple,
  Archive,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  Atom,
  Axe,
  Backpack,
  Banana,
  Bean,
  BedDouble,
  Beef,
  Biohazard,
  Blocks,
  Bomb,
  BookOpen,
  Bot,
  BowArrow,
  Brain,
  BriefcaseBusiness,
  Brush,
  Bug,
  Building,
  Building2,
  Bus,
  Cable,
  CakeSlice,
  CalendarDays,
  CarFront,
  Carrot,
  CaseUpper,
  Castle,
  Cctv,
  Check,
  Cherry,
  ChevronsDown,
  ChevronsUp,
  Circle,
  CircleAlert,
  CircleDashed,
  CircleDot,
  CircleGauge,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  Code,
  Cog,
  Coins,
  Compass,
  Construction,
  Cpu,
  CreditCard,
  Croissant,
  Crosshair,
  Crown,
  Dices,
  Disc3,
  Download,
  Droplets,
  Drumstick,
  Ear,
  Egg,
  Eye,
  EyeOff,
  Feather,
  Film,
  Fish,
  Flame,
  FlaskConical,
  Flower2,
  Footprints,
  Gamepad,
  Gamepad2,
  Gauge,
  Ghost,
  Gift,
  Globe,
  Guitar,
  Hammer,
  Handshake,
  HardDrive,
  HardHat,
  HeartPulse,
  Helicopter,
  HelpCircle,
  History,
  Hourglass,
  House,
  Joystick,
  Keyboard,
  Landmark,
  Leaf,
  Lightbulb,
  Link,
  Map,
  MapPin,
  MessageCircle,
  Mic,
  MicVocal,
  Monitor,
  MonitorSmartphone,
  MoonStar,
  Mountain,
  MountainSnow,
  Music,
  Orbit,
  Package,
  PartyPopper,
  PawPrint,
  PencilRuler,
  PiggyBank,
  Play,
  Radar,
  RefreshCw,
  Repeat,
  Rocket,
  Satellite,
  Scale,
  Scissors,
  Scroll,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Shirt,
  ShoppingCart,
  Shovel,
  Shrink,
  Skull,
  Slice,
  Snowflake,
  Soup,
  Spade,
  Sparkle,
  Sparkles,
  Spline,
  Split,
  Sprout,
  Square,
  Star,
  Store,
  Sun,
  SunMoon,
  Sunset,
  Swords,
  Ticket,
  Timer,
  Tractor,
  TreePalm,
  TreePine,
  Triangle,
  Trophy,
  Tv,
  User,
  UserRound,
  Users,
  UsersRound,
  Video,
  Volleyball,
  VolumeX,
  Waves,
  Wheat,
  Wifi,
  Wind,
  Zap,
};

// Flaggen: Paket flag-icons (MIT). Nur die gebrauchten landen in der App.
export const FLAGS = import.meta.glob<string>("/node_modules/flag-icons/flags/4x3/{ar,at,au,be,br,ca,ch,cn,co,de,dk,eg,es,fi,fr,gb,gh,gr,id,ie,in,ir,it,jp,ke,kr,ma,mx,my,ng,nl,no,nz,ph,pt,ru,se,th,tn,tr,tw,us,vn,za}.svg", { eager: true, query: "?url", import: "default" });
export const flagUrl = (code: string) => FLAGS[`/node_modules/flag-icons/flags/4x3/${code}.svg`];

export const TONES: Record<string, string> = { r: "#ef5350", o: "#f59542", y: "#eec643", g: "#4fc26b", c: "#3fc6d6", b: "#5b8def", p: "#b06cf0", n: "#a3a9b8" };

/** Farbe aufhellen (> 0) oder abdunkeln (< 0) */
export function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by));
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

function Sprite({ name, color }: { name: string; color?: string }) {
  const [standard, rows] = SPRITES[name]!;
  const main = COLORS[color ?? standard]!;
  const fill = (ch: string) => (ch === "X" ? main : ch === "x" ? shade(main, -0.3) : ch === "o" ? shade(main, 0.4) : FIXED[ch]);
  return (
    <svg viewBox="0 0 12 12" shapeRendering="crispEdges" className="dc-quizpic__svg">
      {rows.flatMap((row, y) => [...row].map((ch, x) => (ch === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={fill(ch)} />)))}
    </svg>
  );
}

/** Würfel mit Pixelmuster. Das Muster ist je Material fest, aber frei erzeugt (keine Spieltextur). */
function Block({ material }: { material: string }) {
  const faces = useMemo(() => {
    let seed = [...material].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const base = COLORS[material]!;
    const N = 6;
    return [
      { m: "matrix(1 .5 -1 .5 50 4)", light: 0.14, color: base },
      { m: "matrix(1 .5 0 1 4 27)", light: -0.12, color: material === "grass" ? COLORS.dirt! : base },
      { m: "matrix(1 -.5 0 1 50 50)", light: -0.32, color: material === "grass" ? COLORS.dirt! : base },
    ].map((f) => ({
      m: f.m,
      cells: Array.from({ length: N * N }, (_, i) => ({ x: i % N, y: Math.floor(i / N), fill: shade(f.color, Math.max(-0.75, f.light + (rnd() - 0.5) * 0.2)) })),
    }));
  }, [material]);
  const s = 46 / 6;
  return (
    <svg viewBox="0 0 100 100" className="dc-quizpic__svg">
      {faces.map((f) => (
        <g key={f.m} transform={f.m}>
          {f.cells.map((c) => (
            <rect key={`${c.x}-${c.y}`} x={c.x * s} y={c.y * s} width={s + 0.6} height={s + 0.6} fill={c.fill} />
          ))}
        </g>
      ))}
    </svg>
  );
}

function Motif({ spec }: { spec: string }) {
  const [kind, name, extra] = spec.split(":") as [string, string, string | undefined];
  if (kind === "s") return <Sprite name={name} color={extra} />;
  if (kind === "b") return <Block material={name} />;
  if (kind === "f") return <img src={flagUrl(name)} alt="" draggable={false} className="dc-quizpic__flag" />;
  if (kind === "c") return <span className="dc-quizpic__swatch" style={{ background: name }} />;
  const Icon = ICONS[name]!;
  return <Icon style={{ color: TONES[extra ?? "n"] }} strokeWidth={1.6} />;
}

/** Hintergrundfarbe einer Szene */
function toneOf(spec: string): string {
  const [kind, name, extra] = spec.split(":") as [string, string, string | undefined];
  if (kind === "i") return TONES[extra ?? "n"]!;
  if (kind === "b") return COLORS[name]!;
  if (kind === "s") return COLORS[extra ?? SPRITES[name]![0]]!;
  return kind === "c" ? name : TONES.n!;
}

/** Bild einer Frage (groß) oder Antwort (klein). `hidden`: unscharf, bis geantwortet wurde. */
export function QuizPic({ pic, size, hidden = false }: { pic: Pic; size: "scene" | "thumb"; hidden?: boolean }) {
  const [failed, setFailed] = useState(false);
  const cls = `dc-quizpic is-${size} is-${pic.kind}${hidden ? " is-blurred" : ""}`;
  if (pic.kind === "file") {
    // Fehlende Datei: lieber kein Bild als ein kaputtes
    if (failed) return null;
    return (
      <span className={cls + (pic.shape ? ` is-${pic.shape}` : "")} aria-hidden>
        <img src={coverUrl(pic.file)} alt="" draggable={false} onError={() => setFailed(true)} />
      </span>
    );
  }
  if (pic.kind === "badge") {
    return (
      <span className={cls} aria-hidden>
        <AchievementBadge id={pic.id} category={pic.category} tier={pic.tier} size={size === "scene" ? 120 : 36} />
      </span>
    );
  }
  if (size === "thumb") {
    return (
      <span className={cls} aria-hidden>
        <Motif spec={pic.spec} />
      </span>
    );
  }
  const tone = toneOf(pic.spec);
  return (
    <span className={cls} style={{ background: `radial-gradient(circle at 50% 45%, color-mix(in srgb, ${tone} 38%, transparent), color-mix(in srgb, ${tone} 9%, transparent) 72%)` }} aria-hidden>
      <span className="dc-quizpic__echo is-left">
        <Motif spec={pic.spec} />
      </span>
      <span className="dc-quizpic__echo is-right">
        <Motif spec={pic.spec} />
      </span>
      <span className="dc-quizpic__main">
        <Motif spec={pic.spec} />
      </span>
    </span>
  );
}
