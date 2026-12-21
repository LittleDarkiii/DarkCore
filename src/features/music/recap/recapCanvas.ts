// Wochenrückblick als Bild zeichnen (1080 × 1920, Story-Format) – für „Als Bild speichern“,
// „In Zwischenablage“ und den Slideshow-Export. Alles passiert lokal im Browser-Canvas.
import { drawAchievements } from "../../achievements/RecapAchievements";
import { coverUrl } from "../../../lib/api";
import { LOCALE, t } from "../../../lib/i18n";
import type { WeekRecap } from "../../../lib/types";
import { bestDay, changeText, playerShares, recapTime, weekRange, type SlideId } from "./recap";

export const W = 1080;
export const H = 1920;

export type ExportKind = SlideId | "summary";

export interface Theme {
  accent: string;
  display: string;
  ui: string;
}

export function theme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { accent: v("--dc-accent", "#E04444"), display: v("--dc-font-display", "sans-serif"), ui: v("--dc-font-ui", "sans-serif") };
}

/** Bild laden (Cover-Kanal erlaubt das Auslesen der Pixel). Fehler → null (dann Platzhalter). */
export function loadImage(file: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!file) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = coverUrl(file);
  });
}

export function ellipsis(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s + "…";
}

/** Schriftgröße so weit verkleinern, bis der Text in `max` passt (statt ihn abzuschneiden). */
export function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, weight: number, size: number, family: string, min = size * 0.55) {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (px > min && ctx.measureText(text).width > max) {
    px -= 4;
    ctx.font = `${weight} ${px}px ${family}`;
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Bild „cover“-artig in ein Rechteck einpassen (zuschneiden statt verzerren). */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, w: number, h: number, r: number, round = false) {
  ctx.save();
  if (round) {
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2);
  } else roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (img) {
    const scale = Math.max(w / img.width, h / img.height);
    const iw = img.width * scale;
    const ih = img.height * scale;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    ctx.fillStyle = "#1d1d22";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#55555f";
    ctx.font = `700 ${Math.round(w * 0.35)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♪", x + w / 2, y + h / 2);
  }
  ctx.restore();
}

export function background(ctx: CanvasRenderingContext2D, th: Theme, glow: HTMLImageElement | null) {
  ctx.fillStyle = "#08080a";
  ctx.fillRect(0, 0, W, H);
  if (glow) {
    ctx.save();
    ctx.filter = "blur(70px) saturate(140%)";
    ctx.globalAlpha = 0.45;
    const s = Math.max(W, H) * 1.1;
    ctx.drawImage(glow, (W - s) / 2, -s * 0.2, s, s);
    ctx.restore();
  }
  const g = ctx.createRadialGradient(W * 0.85, H * 0.05, 0, W * 0.85, H * 0.05, W * 1.1);
  g.addColorStop(0, th.accent + "66");
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, "rgba(8,8,10,0.2)");
  fade.addColorStop(0.55, "rgba(8,8,10,0.75)");
  fade.addColorStop(1, "rgba(8,8,10,0.95)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);
}

export function header(ctx: CanvasRenderingContext2D, th: Theme, r: Pick<WeekRecap, "week" | "from" | "to">) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 34px ${th.display}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText("DARK", 90, 140);
  const w = ctx.measureText("DARK").width;
  ctx.fillStyle = th.accent;
  ctx.fillText("CORE", 90 + w, 140);
  ctx.font = `600 30px ${th.ui}`;
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.textAlign = "right";
  ctx.fillText(`${t("KW {week}", { week: r.week })} · ${weekRange(r.from, r.to)}`, W - 90, 140);
  ctx.textAlign = "left";
}

export function footer(ctx: CanvasRenderingContext2D, th: Theme) {
  ctx.font = `500 28px ${th.ui}`;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.textAlign = "center";
  ctx.fillText(t("Erstellt mit DARKCORE · darkcore-website.vercel.app"), W / 2, H - 90);
  ctx.textAlign = "left";
}

export function heading(ctx: CanvasRenderingContext2D, th: Theme, eyebrow: string, title: string, y: number) {
  ctx.font = `700 34px ${th.ui}`;
  ctx.fillStyle = th.accent;
  ctx.fillText(eyebrow.toUpperCase(), 90, y);
  fitFont(ctx, title, W - 180, 800, 96, th.display);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(ellipsis(ctx, title, W - 180), 90, y + 110);
}

export async function renderRecap(r: WeekRecap, kind: ExportKind, artistImages: Record<string, string | null>): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t("Bild konnte nicht erstellt werden"));
  await document.fonts?.ready;
  const th = theme();
  const s = r.stats;
  const covers = await Promise.all(s.topTracks.map((x) => loadImage(x.art)));
  const glow = kind === "game" ? await loadImage(r.game?.coverFile) : covers[0] ?? null;
  background(ctx, th, glow);
  header(ctx, th, r);

  if (kind === "intro") {
    heading(ctx, th, t("Dein Wochenrückblick"), t("Deine Woche in Musik"), 420);
    fitFont(ctx, recapTime(s.totalSecs), W - 180, 800, 190, th.display, 90);
    ctx.fillStyle = th.accent;
    ctx.fillText(ellipsis(ctx, recapTime(s.totalSecs), W - 180), 90, 820);
    ctx.font = `500 44px ${th.ui}`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(t("Musik gehört"), 90, 900);
    ctx.fillText(t("{plays} Songs · {unique} verschiedene", { plays: s.plays.toLocaleString(LOCALE), unique: s.uniqueTracks.toLocaleString(LOCALE) }), 90, 1060);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText(ellipsis(ctx, changeText(s.totalSecs, r.prevTotalSecs), W - 180), 90, 1140);
    if (covers[0]) drawCover(ctx, covers[0], 90, 1260, 420, 420, 36);
    if (s.topTracks[0]) {
      ctx.font = `700 34px ${th.ui}`;
      ctx.fillStyle = th.accent;
      ctx.fillText(t("Song der Woche").toUpperCase(), 560, 1360);
      ctx.font = `800 56px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, s.topTracks[0].title, W - 650), 560, 1440);
      ctx.font = `500 40px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillText(ellipsis(ctx, s.topTracks[0].artist, W - 650), 560, 1500);
    }
  } else if (kind === "songs") {
    heading(ctx, th, t("Top 5"), t("Deine Songs"), 330);
    s.topTracks.slice(0, 5).forEach((tr, i) => {
      const y = 560 + i * 250;
      ctx.font = `800 64px ${th.display}`;
      ctx.fillStyle = i === 0 ? th.accent : "rgba(255,255,255,0.5)";
      ctx.fillText(String(i + 1), 90, y + 125);
      drawCover(ctx, covers[i] ?? null, 180, y, 200, 200, 22);
      ctx.font = `800 52px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, tr.title, W - 520), 420, y + 80);
      ctx.font = `500 38px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillText(ellipsis(ctx, tr.artist, W - 520), 420, y + 135);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillText(t("{plays}× · {time}", { plays: tr.plays, time: recapTime(tr.secs) }), 420, y + 185);
    });
  } else if (kind === "artists") {
    heading(ctx, th, t("Top 5"), t("Deine Künstler"), 330);
    const imgs = await Promise.all(s.topArtists.map((a) => loadImage(artistImages[a.artist])));
    s.topArtists.slice(0, 5).forEach((a, i) => {
      const y = 560 + i * 250;
      ctx.font = `800 64px ${th.display}`;
      ctx.fillStyle = i === 0 ? th.accent : "rgba(255,255,255,0.5)";
      ctx.fillText(String(i + 1), 90, y + 125);
      drawCover(ctx, imgs[i] ?? null, 180, y, 200, 200, 100, true);
      ctx.font = `800 56px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, a.artist, W - 520), 420, y + 95);
      ctx.font = `500 38px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillText(t("{time} · {plays} Songs", { time: recapTime(a.secs), plays: a.plays }), 420, y + 155);
    });
  } else if (kind === "game" && r.game) {
    heading(ctx, th, t("Spiel der Woche"), t("Musik beim Zocken"), 330);
    const cover = await loadImage(r.game.coverFile);
    drawCover(ctx, cover, (W - 520) / 2, 560, 520, 780, 36);
    ctx.textAlign = "center";
    ctx.font = `800 72px ${th.display}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(ellipsis(ctx, r.game.name, W - 180), W / 2, 1460);
    ctx.font = `600 46px ${th.ui}`;
    ctx.fillStyle = th.accent;
    ctx.fillText(t("{time} Musik beim Zocken", { time: recapTime(r.game.musicSecs) }), W / 2, 1550);
    if (r.game.playSecs > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = `500 40px ${th.ui}`;
      ctx.fillText(t("{time} gespielt", { time: recapTime(r.game.playSecs) }), W / 2, 1620);
    }
    ctx.textAlign = "left";
  } else if (kind === "achievements") {
    drawAchievements(ctx, th, r.achievements);
  } else if (kind === "outro") {
    heading(ctx, th, t("Fazit"), t("Deine Woche"), 330);
    let y = 640;
    const line = (label: string, value: string) => {
      ctx.font = `600 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillText(label.toUpperCase(), 90, y);
      ctx.font = `800 64px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, value, W - 180), 90, y + 80);
      y += 200;
    };
    const best = bestDay(r);
    if (best) line(t("Stärkster Tag"), `${best.day} · ${recapTime(best.secs)}`);
    if (s.topArtists[0]) line(t("Künstler der Woche"), s.topArtists[0].artist);
    if (s.topAlbums[0]) line(t("Album der Woche"), s.topAlbums[0].album);
    const shares = playerShares(r);
    if (shares.length) {
      ctx.font = `600 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillText(t("Gehört über").toUpperCase(), 90, y);
      y += 40;
      shares.slice(0, 4).forEach((p) => {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        roundRect(ctx, 90, y, W - 180, 70, 16);
        ctx.fill();
        ctx.fillStyle = th.accent;
        roundRect(ctx, 90, y, Math.max(70, ((W - 180) * p.percent) / 100), 70, 16);
        ctx.fill();
        ctx.font = `700 36px ${th.ui}`;
        ctx.fillStyle = "#fff";
        ctx.fillText(ellipsis(ctx, `${p.name} · ${p.percent} %`, W - 240), 120, y + 47);
        y += 95;
      });
    }
  } else {
    // Zusammenfassung auf einem Bild (zum Teilen)
    heading(ctx, th, t("Dein Wochenrückblick"), recapTime(s.totalSecs), 330);
    ctx.font = `500 40px ${th.ui}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(t("{plays} Songs · {unique} verschiedene", { plays: s.plays.toLocaleString(LOCALE), unique: s.uniqueTracks.toLocaleString(LOCALE) }), 90, 520);
    ctx.font = `700 34px ${th.ui}`;
    ctx.fillStyle = th.accent;
    ctx.fillText(t("Top 5 Songs").toUpperCase(), 90, 630);
    s.topTracks.slice(0, 5).forEach((tr, i) => {
      const y = 665 + i * 136;
      drawCover(ctx, covers[i] ?? null, 90, y, 112, 112, 16);
      ctx.font = `800 44px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, `${i + 1}. ${tr.title}`, W - 340), 230, y + 50);
      ctx.font = `500 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillText(ellipsis(ctx, tr.artist, W - 340), 230, y + 95);
    });
    let y = 665 + Math.max(1, Math.min(5, s.topTracks.length)) * 136 + 50;
    ctx.font = `700 34px ${th.ui}`;
    ctx.fillStyle = th.accent;
    ctx.fillText(t("Top Künstler").toUpperCase(), 90, y);
    ctx.font = `700 40px ${th.ui}`;
    ctx.fillStyle = "#fff";
    const artists = s.topArtists.slice(0, r.game ? 3 : 5);
    artists.forEach((a, i) => {
      ctx.fillText(ellipsis(ctx, `${i + 1}. ${a.artist}`, W - 180), 90, y + 62 + i * 56);
    });
    y += 62 + artists.length * 56 + 30;
    if (r.game && y < H - 200) {
      ctx.font = `700 34px ${th.ui}`;
      ctx.fillStyle = th.accent;
      ctx.fillText(t("Spiel der Woche").toUpperCase(), 90, y);
      ctx.font = `700 42px ${th.ui}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, t("{game} · {time} Musik", { game: r.game.name, time: recapTime(r.game.musicSecs) }), W - 180), 90, y + 66);
    }
  }

  footer(ctx, th);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t("Bild konnte nicht erstellt werden")))), "image/png"),
  );
}
