// Karte „Erfolge der Woche“ – im Spiele- und im Musik-Wochenrückblick, als Folie und als Bild.
import { t, tp } from "../../lib/i18n";
import type { GameRecap } from "../../lib/types";
import { ellipsis, fitFont, heading, W, type Theme } from "../music/recap/recapCanvas";
import { AchievementBadge } from "./AchievementBadge";
import { badgeColors } from "./achievements";

type WeekUnlock = GameRecap["achievements"][number];
const SHOWN = 6;

export function AchievementsSlide({ list }: { list: WeekUnlock[] }) {
  const shown = list.slice(0, SHOWN);
  const more = list.length - shown.length;
  return (
    <div className="dc-recap__slide">
      <span className="dc-recap__eyebrow">{t("Erfolge der Woche")}</span>
      <h2>{tp(list.length, "{n} Erfolg freigeschaltet", "{n} Erfolge freigeschaltet")}</h2>
      <ul className="dc-recap__list dc-grecap__ach">
        {shown.map((a, i) => (
          <li key={a.id} style={{ animationDelay: `${150 + i * 140}ms` }}>
            <AchievementBadge id={a.id} category={a.category} tier={a.tier} size={52} />
            <b>{a.name}</b>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="dc-recap__muted">{t("und {n} weitere", { n: more })}</p>}
    </div>
  );
}

/** Dieselbe Karte als Bild (1080 × 1920) */
export function drawAchievements(ctx: CanvasRenderingContext2D, th: Theme, list: WeekUnlock[]) {
  heading(ctx, th, t("Erfolge der Woche"), tp(list.length, "{n} Erfolg freigeschaltet", "{n} Erfolge freigeschaltet"), 330);
  list.slice(0, SHOWN).forEach((a, i) => {
    const y = 620 + i * 180;
    const [light, dark] = badgeColors(a);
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
  if (list.length > SHOWN) {
    ctx.font = `500 38px ${th.ui}`;
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillText(t("und {n} weitere", { n: list.length - SHOWN }), 90, 1700);
  }
}
