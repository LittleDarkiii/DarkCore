// Spiele-Wochenrückblick als Bild (1080 × 1920) – nutzt die Zeichen-Hilfen des Musik-Rückblicks.
import { formatPlaytime } from "../../../lib/format";
import { t, tp } from "../../../lib/i18n";
import type { Game, GameRecap } from "../../../lib/types";
import { background, drawCover, ellipsis, fitFont, footer, header, heading, loadImage, roundRect, theme, H, W } from "../../music/recap/recapCanvas";
import { TIER_COLORS } from "../../achievements/achievements";
import { coverOf, gameLabel } from "../../games/variants";
import { bestGameDay, gameChangeText, weekdayLabels, type GameSlide } from "./recapData";

export type GameExport = GameSlide | "summary";

const nameOf = (id: number, games: Game[]) => games.find((g) => g.id === id)?.name ?? t("Entferntes Spiel");
const variantName = (id: number | undefined, games: Game[]) => (id == null ? null : (games.find((g) => g.id === id)?.name ?? null));

export async function renderGameRecap(r: GameRecap, kind: GameExport, games: Game[], weeklyGoalSecs: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t("Bild konnte nicht erstellt werden"));
  await document.fonts?.ready;
  const th = theme();
  const covers = await Promise.all(r.topGames.map((g) => loadImage(coverOf(games.find((x) => x.id === g.gameId), games))));
  background(ctx, th, covers[0] ?? null);
  header(ctx, th, r);

  if (kind === "intro") {
    heading(ctx, th, t("Dein Wochenrückblick"), t("Deine Woche im Spiel"), 420);
    fitFont(ctx, formatPlaytime(r.totalSecs), W - 180, 800, 190, th.display, 90);
    ctx.fillStyle = th.accent;
    ctx.fillText(ellipsis(ctx, formatPlaytime(r.totalSecs), W - 180), 90, 820);
    ctx.font = `500 44px ${th.ui}`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(t("gespielt"), 90, 900);
    ctx.fillText(t("{sessions} Sitzungen an {days} Tagen", { sessions: r.sessions, days: r.daysPlayed }), 90, 1060);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText(ellipsis(ctx, gameChangeText(r.totalSecs, r.prevTotalSecs), W - 180), 90, 1140);
    if (r.topGames[0]) {
      drawCover(ctx, covers[0] ?? null, 90, 1240, 300, 450, 28);
      ctx.font = `700 34px ${th.ui}`;
      ctx.fillStyle = th.accent;
      ctx.fillText(t("Spiel der Woche").toUpperCase(), 440, 1380);
      fitFont(ctx, nameOf(r.topGames[0].gameId, games), W - 530, 800, 60, th.display, 40);
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, nameOf(r.topGames[0].gameId, games), W - 530), 440, 1460);
      ctx.font = `500 40px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillText(formatPlaytime(r.topGames[0].secs), 440, 1520);
    }
  } else if (kind === "top") {
    heading(ctx, th, t("Top 5"), t("Deine Spiele"), 330);
    r.topGames.slice(0, 5).forEach((g, i) => {
      const y = 540 + i * 260;
      ctx.font = `800 64px ${th.display}`;
      ctx.fillStyle = i === 0 ? th.accent : "rgba(255,255,255,0.5)";
      ctx.fillText(String(i + 1), 90, y + 135);
      drawCover(ctx, covers[i] ?? null, 180, y, 150, 225, 18);
      fitFont(ctx, nameOf(g.gameId, games), W - 470, 800, 52, th.display, 36);
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, nameOf(g.gameId, games), W - 470), 370, y + 80);
      ctx.font = `600 40px ${th.ui}`;
      ctx.fillStyle = th.accent;
      ctx.fillText(formatPlaytime(g.secs), 370, y + 135);
      ctx.font = `500 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      const variant = variantName(g.topVariant?.[0], games);
      const sub = variant ? t("meist {variant}", { variant }) : tp(g.sessions, "{n} Sitzung", "{n} Sitzungen");
      ctx.fillText(ellipsis(ctx, sub, W - 470), 370, y + 185);
    });
  } else if (kind === "highlights") {
    heading(ctx, th, t("Highlights"), t("Deine Woche"), 330);
    const best = bestGameDay(r);
    let y = 620;
    const line = (label: string, value: string) => {
      ctx.font = `600 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillText(label.toUpperCase(), 90, y);
      fitFont(ctx, value, W - 180, 800, 64, th.display, 40);
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, value, W - 180), 90, y + 80);
      y += 200;
    };
    if (best) line(t("Stärkster Tag"), `${best.day} · ${formatPlaytime(best.secs)}`);
    if (r.longest) line(t("Längste Sitzung"), `${formatPlaytime(r.longest.secs)} · ${nameOf(r.longest.gameId, games)}`);
    // Säulen je Wochentag
    const max = Math.max(...r.daily, 1);
    const labels = weekdayLabels(r);
    const bw = 100;
    const gap = (W - 180 - bw * 7) / 6;
    const baseY = 1650;
    r.daily.forEach((s, i) => {
      const x = 90 + i * (bw + gap);
      const h = Math.max(8, (s / max) * 420);
      ctx.fillStyle = s > 0 ? th.accent : "rgba(255,255,255,0.12)";
      roundRect(ctx, x, baseY - h, bw, h, 14);
      ctx.fill();
      ctx.font = `600 30px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.textAlign = "center";
      ctx.fillText(labels[i]!, x + bw / 2, baseY + 50);
      ctx.textAlign = "left";
    });
  } else if (kind === "goals") {
    heading(ctx, th, t("Ziele & Backlog"), t("Dein Fortschritt"), 330);
    let y = 640;
    if (weeklyGoalSecs > 0) {
      const pct = Math.min(100, Math.round((r.totalSecs / weeklyGoalSecs) * 100));
      ctx.font = `600 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillText(t("Wochenziel").toUpperCase(), 90, y);
      ctx.font = `800 64px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(`${formatPlaytime(r.totalSecs)} / ${formatPlaytime(weeklyGoalSecs)}`, 90, y + 80);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      roundRect(ctx, 90, y + 120, W - 180, 40, 20);
      ctx.fill();
      ctx.fillStyle = r.totalSecs >= weeklyGoalSecs ? "#3ecf8e" : th.accent;
      roundRect(ctx, 90, y + 120, Math.max(40, ((W - 180) * pct) / 100), 40, 20);
      ctx.fill();
      y += 300;
    }
    if (r.completed.length) {
      ctx.font = `600 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillText(t("Durchgespielt").toUpperCase(), 90, y);
      ctx.font = `800 56px ${th.display}`;
      ctx.fillStyle = "#fff";
      r.completed.slice(0, 5).forEach((id, i) => ctx.fillText(ellipsis(ctx, `✓ ${gameLabel(games.find((g) => g.id === id), games) || t("Spiel")}`, W - 180), 90, y + 80 + i * 80));
    }
  } else if (kind === "achievements") {
    heading(ctx, th, t("Erfolge der Woche"), tp(r.achievements.length, "{n} Erfolg freigeschaltet", "{n} Erfolge freigeschaltet"), 330);
    r.achievements.slice(0, 6).forEach((a, i) => {
      const y = 620 + i * 180;
      const [light, dark] = TIER_COLORS[a.tier];
      const grad = ctx.createLinearGradient(90, y - 65, 90, y + 65);
      grad.addColorStop(0, light);
      grad.addColorStop(1, dark);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const w = (Math.PI / 3) * k - Math.PI / 2;
        ctx.lineTo(150 + Math.cos(w) * 65, y + Math.sin(w) * 65);
      }
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.textAlign = "center";
      ctx.font = `700 56px ${th.ui}`;
      ctx.fillStyle = "#fff";
      ctx.fillText("★", 150, y + 20);
      ctx.textAlign = "left";
      fitFont(ctx, a.name, W - 350, 800, 58, th.display, 36);
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, a.name, W - 350), 260, y + 20);
    });
    if (r.achievements.length > 6) {
      ctx.font = `500 38px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillText(t("und {n} weitere", { n: r.achievements.length - 6 }), 90, 1700);
    }
  } else if (kind === "outro" && r.topGames[0]) {
    heading(ctx, th, t("Spiel der Woche"), nameOf(r.topGames[0].gameId, games), 330);
    drawCover(ctx, covers[0] ?? null, (W - 560) / 2, 560, 560, 840, 36);
    ctx.textAlign = "center";
    ctx.font = `700 52px ${th.ui}`;
    ctx.fillStyle = th.accent;
    ctx.fillText(formatPlaytime(r.topGames[0].secs), W / 2, 1520);
    const variant = variantName(r.topGames[0].topVariant?.[0], games);
    if (variant) {
      ctx.font = `500 38px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillText(t("meist {variant}", { variant }), W / 2, 1590);
    }
    ctx.textAlign = "left";
  } else {
    // Zusammenfassung auf einem Bild
    heading(ctx, th, t("Dein Wochenrückblick"), formatPlaytime(r.totalSecs), 330);
    ctx.font = `500 40px ${th.ui}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(t("{sessions} Sitzungen an {days} Tagen", { sessions: r.sessions, days: r.daysPlayed }), 90, 520);
    ctx.font = `700 34px ${th.ui}`;
    ctx.fillStyle = th.accent;
    ctx.fillText(t("Top 5 Spiele").toUpperCase(), 90, 630);
    r.topGames.slice(0, 5).forEach((g, i) => {
      const y = 665 + i * 170;
      drawCover(ctx, covers[i] ?? null, 90, y, 100, 150, 14);
      ctx.font = `800 46px ${th.display}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, `${i + 1}. ${nameOf(g.gameId, games)}`, W - 340), 220, y + 60);
      ctx.font = `500 34px ${th.ui}`;
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      const variant = variantName(g.topVariant?.[0], games);
      ctx.fillText(ellipsis(ctx, formatPlaytime(g.secs) + (variant ? ` · ${t("meist {variant}", { variant })}` : ""), W - 340), 220, y + 110);
    });
    const best = bestGameDay(r);
    let y = 665 + Math.max(1, Math.min(5, r.topGames.length)) * 170 + 60;
    for (const [label, value] of [
      [t("Stärkster Tag"), best ? `${best.day} · ${formatPlaytime(best.secs)}` : null],
      [t("Längste Sitzung"), r.longest ? `${formatPlaytime(r.longest.secs)} · ${nameOf(r.longest.gameId, games)}` : null],
    ] as const) {
      if (!value || y > H - 240) continue;
      ctx.font = `700 32px ${th.ui}`;
      ctx.fillStyle = th.accent;
      ctx.fillText(label.toUpperCase(), 90, y);
      ctx.font = `700 42px ${th.ui}`;
      ctx.fillStyle = "#fff";
      ctx.fillText(ellipsis(ctx, value, W - 180), 90, y + 58);
      y += 130;
    }
  }

  footer(ctx, th);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t("Bild konnte nicht erstellt werden")))), "image/png"));
}
