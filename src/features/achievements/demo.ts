// Nur Entwicklung: Beispiel-Erfolge für die Browser-Vorschau („?achievements-demo“)
import { useAchievements } from "../../lib/store/achievements";
import { useSettings } from "../../lib/store/settings";
import type { Achievement, AchievementCategory, AchievementTier } from "../../lib/types";

const H = 3600;
type Row = [AchievementCategory, AchievementTier, string, string, number, number, number, number, string | null];
const ROWS: Row[] = [
  ["game", "bronze", "Eingespielt", "10 Stunden in einem Spiel, an mindestens 3 Tagen", 47 * H, 10 * H, 14, 3, "2026-11-02T20:10:00Z"],
  ["game", "silver", "Stammspieler", "50 Stunden in einem Spiel, an mindestens 10 Tagen", 47 * H, 50 * H, 14, 10, null],
  ["game", "gold", "Hundert Stunden", "100 Stunden in einem Spiel, an mindestens 20 Tagen", 47 * H, 100 * H, 14, 20, null],
  ["game", "diamond", "Zweites Zuhause", "250 Stunden in einem Spiel, an mindestens 45 Tagen", 47 * H, 250 * H, 14, 45, null],
  ["total", "bronze", "Erste Schritte", "25 Stunden Spielzeit insgesamt, an mindestens 5 Tagen", 120 * H, 25 * H, 18, 5, "2026-11-08T19:00:00Z"],
  ["total", "silver", "Eingetaucht", "100 Stunden Spielzeit insgesamt, an mindestens 20 Tagen", 120 * H, 100 * H, 18, 20, null],
  ["games", "bronze", "Neugierig", "3 verschiedene Spiele gespielt", 7, 3, 0, 0, "2026-11-04T19:00:00Z"],
  ["games", "silver", "Entdecker", "10 verschiedene Spiele gespielt", 7, 10, 0, 0, null],
  ["streak", "bronze", "Dranbleiber", "3 Tage in Folge gespielt", 5, 3, 0, 0, "2026-11-05T19:00:00Z"],
  ["streak", "silver", "Perfekte Woche", "7 Tage in Folge gespielt", 5, 7, 0, 0, null],
  ["hidden", "secret", "Nachteule", "An 5 Tagen zwischen 0 und 4 Uhr losgespielt", 5, 5, 0, 0, "2026-12-01T01:20:00Z"],
  ["hidden", "secret", "", "", 0, 0, 0, 0, null],
  ["musicTotal", "bronze", "Ohren auf", "50 Stunden Musik insgesamt", 98 * H, 50 * H, 0, 0, "2026-12-15T21:00:00Z"],
  ["artist", "bronze", "Fan", "10 Stunden einen Künstler gehört", 19 * H, 10 * H, 0, 0, "2026-12-12T20:00:00Z"],
  ["artist", "silver", "Superfan", "50 Stunden einen Künstler gehört", 19 * H, 50 * H, 0, 0, null],
];

export function seedAchievements(): void {
  const list: Achievement[] = ROWS.map(([category, tier, name, description, value, target, days, daysTarget, unlockedAt], i) => ({
    id: `demo-${i}`,
    rp: 25,
    category,
    tier,
    name: name || null,
    description: description || null,
    percent: unlockedAt ? 100 : target ? Math.floor(Math.min(value / target, daysTarget ? days / daysTarget : 1) * 100) : 0,
    value,
    target,
    days,
    daysTarget,
    gameId: null,
    gameName: category === "game" ? "Elden Ring" : null,
    group: category === "artist" || category === "musicTotal" ? "music" : "games",
    subject: category === "artist" ? "Sleep Token" : null,
    art: null,
    unlockedAt,
    seen: category !== "hidden",
  }));
  useAchievements.setState({ list });
  useSettings.setState({
    values: {
      "module.music": "1",
      "module.quiz": "1",
      "dashboard.layout": JSON.stringify({ version: 1, widgets: [{ id: "achievements", enabled: true, span: 4 }] }),
    },
  });
}
