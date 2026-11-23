// Systemwächter: Hilfen für die Speicherplatz-Regeln (gleiche Logik wie im Backend).
import type { DiskStats, WatchdogDiskRule } from "../../lib/types";

export const MAX_DISK_RULES = 16;
export const DISK_MIN = 1;
export const DISK_MAX = 50;

/** „d:“, „D:\\“ und „D:/“ sind dasselbe Laufwerk (wie im Backend). */
export function normalizeMount(m: string) {
  const t = m.trim().replace(/[\\/]+$/, "").toUpperCase();
  return t ? `${t}\\` : "";
}

export const freePct = (d: DiskStats) => (d.available / d.total) * 100;

/** Laufwerke, die eine Regel prüft: alle internen – oder genau das gewählte. */
export function disksForRule(rule: WatchdogDiskRule, disks: DiskStats[]) {
  const target = normalizeMount(rule.mount);
  return disks.filter((d) => d.total > 0 && (target ? normalizeMount(d.mount) === target : !d.removable));
}
