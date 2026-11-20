// Einheitliche Formatierung von Datum und Zeit (deutsch).

const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const relFmt = new Intl.RelativeTimeFormat("de-DE", { numeric: "auto" });

export function formatDate(iso: string | null | undefined): string {
  return iso ? dateFmt.format(new Date(iso)) : "—";
}

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTimeFmt.format(new Date(iso)) : "—";
}

/** „vor 5 Minuten“, „gestern“, „vor 3 Tagen“ … */
export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "Noch nie";
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "Gerade eben";
  if (abs < 3600) return relFmt.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relFmt.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relFmt.format(Math.round(seconds / 86400), "day");
  return formatDate(iso);
}

// ── Hardware ──

const num = (v: number, digits: number) =>
  v.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 17064120320 → „15,9 GB“ (Basis 1024, wie im Windows Task-Manager) */
export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${num(v, i === 0 ? 0 : digits)} ${units[i]}`;
}

/** Bytes pro Sekunde → „1,2 MB/s“ */
export function formatRate(bps: number | null | undefined): string {
  if (bps == null) return "—";
  return `${formatBytes(bps, bps >= 1024 * 1024 ? 1 : 0)}/s`;
}

/** 3947 → „3,95 GHz“ */
export function formatMhz(mhz: number | null | undefined): string {
  if (mhz == null) return "—";
  return mhz >= 1000 ? `${num(mhz / 1000, 2)} GHz` : `${mhz} MHz`;
}

export function formatPercent(v: number | null | undefined, digits = 0): string {
  return v == null ? "—" : `${num(v, digits)} %`;
}

export function formatTemp(c: number | null | undefined): string {
  return c == null ? "—" : `${Math.round(c)} °C`;
}

/** Sekunden → „10 Std. 27 Min.“ */
export function formatDuration(secs: number | null | undefined): string {
  if (secs == null) return "—";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d) return `${d} T. ${h} Std.`;
  if (h) return `${h} Std. ${m} Min.`;
  return `${m} Min.`;
}

/** Fehler aus dem Backend als lesbaren Text. */
export function errorText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}
