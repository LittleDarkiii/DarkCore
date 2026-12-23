// Quiz-Ergebnis als Bild (1080 × 1920), im selben Stil wie die Wochenrückblicke.
import { t } from "../../lib/i18n";
import { background, ellipsis, fitFont, drawCover, footer, H, loadImage, theme, W } from "../music/recap/recapCanvas";

export async function renderQuizResult(title: string, score: number, total: number, verdict: string, cover: string | null): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t("Bild konnte nicht erstellt werden"));
  await document.fonts?.ready;
  const th = theme();
  const img = await loadImage(cover);
  background(ctx, th, img);

  ctx.textBaseline = "alphabetic";
  ctx.font = `700 34px ${th.display}`;
  ctx.fillStyle = "#fff";
  ctx.fillText("DARK", 90, 140);
  const w = ctx.measureText("DARK").width;
  ctx.fillStyle = th.accent;
  ctx.fillText("CORE", 90 + w, 140);

  const center = (text: string, y: number, weight: number, size: number, family: string, color: string) => {
    fitFont(ctx, text, W - 180, weight, size, family, size * 0.4);
    ctx.fillStyle = color;
    ctx.fillText(ellipsis(ctx, text, W - 180), W / 2, y);
  };
  ctx.textAlign = "center";
  center(t("Quiz").toUpperCase(), 560, 700, 38, th.ui, th.accent);
  center(title, 680, 800, 96, th.display, "#fff");
  center(`${score} / ${total}`, 1020, 800, 280, th.display, th.accent);
  center(verdict, 1170, 700, 60, th.ui, "#fff");
  center(t("Schaffst du mehr?"), 1270, 500, 44, th.ui, "rgba(255,255,255,0.65)");
  if (img) drawCover(ctx, img, W / 2 - 135, 1370, 270, Math.min(360, (270 * img.height) / img.width), 24);
  ctx.textAlign = "left";
  footer(ctx, th);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t("Bild konnte nicht erstellt werden")))), "image/png"));
}
