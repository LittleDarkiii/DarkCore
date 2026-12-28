// Der eigene Kern als Bild zum Teilen (1200 × 1200). Enthält nur, was auch in der Kernkammer steht.
import { formatDate, formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import type { CoreDna } from "../../lib/types";
import { renderReactor } from "./CoreReactor";
import type { CoreShape } from "./ranks";

export async function renderCoreCard({ dna, shape, name, reachedAt, demo }: { demo: boolean; dna: CoreDna; shape: CoreShape; name: string; reachedAt: string | null }): Promise<Blob> {
  const W = 1200;
  await document.fonts.load('800 120px "Oxanium Variable"');
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = W;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#070607";
  ctx.fillRect(0, 0, W, W);
  const glow = ctx.createRadialGradient(W / 2, 470, 60, W / 2, 470, 760);
  glow.addColorStop(0, "rgba(255, 80, 50, 0.22)");
  glow.addColorStop(1, "rgba(255, 80, 50, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, W);
  const reactor = renderReactor(shape, 860);
  if (reactor) ctx.drawImage(reactor, (W - 860) / 2, 40);

  const text = (value: string, y: number, font: string, color: string, spacing = "0px") => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.letterSpacing = spacing;
    ctx.fillText(value, W / 2, y, W - 120);
  };
  const display = '"Oxanium Variable", "Segoe UI", sans-serif';
  const ui = '"Inter Variable", "Segoe UI", sans-serif';
  if (name) text(name, 916, `600 40px ${ui}`, "#cfcfcf");
  text("CORE", 1036, `800 132px ${display}`, "#fff4d6", "26px");
  text(
    [formatPlaytime(dna.totalSecs), tp(dna.daysPlayed, "{n} Spieltag", "{n} Spieltage"), reachedAt && t("Erwacht am {date}", { date: formatDate(reachedAt) })].filter(Boolean).join("  ·  "),
    1096,
    `500 30px ${ui}`,
    "#a8a8a8",
  );
  text(demo ? "DARKCORE DEMO · BEISPIELDATEN" : "DARKCORE", 1156, `700 26px ${display}`, "#ff5a3c", "8px");
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG"))), "image/png"));
}
