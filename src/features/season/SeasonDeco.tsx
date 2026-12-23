// Selbst gezeichnete Deko der Saison-Modi (keine fremden Grafiken).
// Jeder Eintrag ist freiwillig: Fehlt einer, hat der Modus dort einfach keine Deko.
import type { ReactNode } from "react";
import type { SeasonId } from "./seasons";
import { useSeason } from "./useSeason";
import "./season.css";

const Pumpkin = () => (
  <g>
    <path d="M20 9c0-4 2-6 5-7l2 3c-2 1-3 2-3 5z" fill="#5f8f3a" />
    <ellipse cx="11" cy="23" rx="9" ry="12" fill="#c95a12" />
    <ellipse cx="33" cy="23" rx="9" ry="12" fill="#c95a12" />
    <ellipse cx="22" cy="23" rx="12" ry="14" fill="#f07a22" />
    <path d="M13 17l6 5h-7zM31 17l-6 5h7z" fill="#ffd76a" />
    <path d="M10 26l5 2 3-2 4 3 4-3 3 2 5-2c-2 7-7 9-12 9s-10-2-12-9z" fill="#ffd76a" />
  </g>
);

const Egg = ({ base, stripe }: { base: string; stripe: string }) => (
  <g>
    <path d="M12 1c6 0 10 10 10 17a10 10 0 0 1-20 0C2 11 6 1 12 1z" fill={base} />
    <path d="M3 14l3 3 3-3 3 3 3-3 3 3 3-3v3l-3 3-3-3-3 3-3-3-3 3-3-3z" fill={stripe} />
    <circle cx="9" cy="8" r="1.4" fill={stripe} />
    <circle cx="15" cy="8" r="1.4" fill={stripe} />
    <circle cx="12" cy="24" r="1.4" fill={stripe} />
  </g>
);

const Bat = () => <path d="M20 5l2 3h3l2-3 1 5c4-4 9-5 18-4-4 2-6 5-6 9-4-2-7-1-9 1l-7 6-8-6c-2-2-5-3-9-1 0-4-2-7-6-9 9-1 14 0 18 4z" transform="translate(-1)" />;

// ── Symbol neben dem Schriftzug (Titelleiste und Mini-Modus) ─

const BADGES: Partial<Record<SeasonId, ReactNode>> = {
  christmas: (
    <svg viewBox="0 0 28 24">
      <path d="M4 18C5 9 11 3 17 3c4 0 7 4 8 9l-3 1c-1-2-2-3-3-3 1 3 2 5 2 8z" fill="#f05252" />
      <rect x="2" y="16" width="21" height="6" rx="3" fill="#fff" />
      <circle cx="24" cy="14" r="3" fill="#fff" />
    </svg>
  ),
  newyear: (
    <svg viewBox="0 0 24 24" stroke="#e8b53a" strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.4 3.4M15.6 15.6L19 19M19 5l-3.4 3.4M8.4 15.6L5 19" />
      <circle cx="12" cy="12" r="1.4" fill="#fff1c4" stroke="none" />
    </svg>
  ),
  easter: (
    <svg viewBox="0 0 24 29">
      <Egg base="#f2a7c3" stripe="#f6e3a1" />
    </svg>
  ),
  halloween: (
    <svg viewBox="0 0 44 38">
      <Pumpkin />
    </svg>
  ),
};

export function SeasonBadge({ size }: { size: number }) {
  const season = useSeason();
  const badge = season && BADGES[season.id];
  if (!badge) return null;
  return (
    <span className="dc-season-badge" style={{ width: size, height: size }} aria-hidden>
      {badge}
    </span>
  );
}

// ── Ecke unten in der Seitenleiste ───────────────────────────

const CORNERS: Partial<Record<SeasonId, ReactNode>> = {
  christmas: (
    <svg viewBox="0 0 62 44">
      <path d="M20 2l8 12h-4l7 10h-5l8 12H6l8-12H9l7-10h-4z" fill="#2a9d64" />
      <rect x="17" y="36" width="6" height="6" fill="#7a4a2b" />
      <circle cx="20" cy="3" r="2.6" fill="#f2c14e" />
      <circle cx="17" cy="19" r="2" fill="#f05252" />
      <circle cx="25" cy="29" r="2" fill="#f2c14e" />
      <circle cx="14" cy="31" r="2" fill="#f05252" />
      <rect x="39" y="27" width="18" height="15" rx="1.5" fill="#f05252" />
      <path d="M46.5 27h3v15h-3zM39 32h18v3H39z" fill="#f2c14e" />
      <path d="M48 27c-6-1-6-7-2-6 2 0 2 4 2 6zm0 0c6-1 6-7 2-6-2 0-2 4-2 6z" fill="#f2c14e" />
    </svg>
  ),
  newyear: (
    <svg viewBox="0 0 62 44">
      <g fill="none" stroke="#fff1c4" strokeWidth="1.6">
        <path d="M15 12l9 3-4 13a5 5 0 0 1-9-3zM15 28l-4 12M7 39l8 3" />
        <path d="M47 12l-9 3 4 13a5 5 0 0 0 9-3zM47 28l4 12M55 39l-8 3" />
      </g>
      <path d="M13.5 18l8 2.6-2.4 7a4 4 0 0 1-7-2.5zM48.5 18l-8 2.6 2.4 7a4 4 0 0 0 7-2.5z" fill="#e8b53a" />
      <path d="M31 2v6M25 5l3 4M37 5l-3 4" stroke="#e8b53a" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  easter: (
    <svg viewBox="0 0 74 44">
      <g transform="translate(4 14) rotate(-10 12 15)">
        <Egg base="#a5ddc0" stripe="#fff6d6" />
      </g>
      <g transform="translate(25 10)">
        <Egg base="#f2a7c3" stripe="#f6e3a1" />
      </g>
      <g transform="translate(46 14) rotate(10 12 15)">
        <Egg base="#c9b6f2" stripe="#a5ddc0" />
      </g>
      <path d="M0 44l3-10 3 8 4-12 3 12 4-9 3 9 4-12 4 12 4-10 3 10 4-12 3 12 4-9 4 9 4-12 3 12 4-10 4 10 3-8 4 10z" fill="#5fae7e" />
    </svg>
  ),
  halloween: (
    <svg viewBox="0 0 74 44">
      <g transform="translate(28 5)">
        <Pumpkin />
      </g>
      <g transform="translate(2 19) scale(.62)">
        <Pumpkin />
      </g>
    </svg>
  ),
};

export function SeasonCorner() {
  const season = useSeason();
  const corner = season && CORNERS[season.id];
  return corner ? (
    <span className="dc-season-corner" aria-hidden>
      {corner}
    </span>
  ) : null;
}

// ── Hinter dem Seiteninhalt (oberer Rand und Ecken) ──────────

const BACKDROPS: Partial<Record<SeasonId, ReactNode>> = {
  christmas: (
    <>
      <i className="dc-season-garland" />
      <i className="dc-season-garland is-a" />
      <i className="dc-season-garland is-b" />
      <i className="dc-season-snowdrift" />
    </>
  ),
  easter: (
    <>
      <svg className="dc-season-peek is-left" viewBox="0 0 24 29">
        <Egg base="#c9b6f2" stripe="#f6e3a1" />
      </svg>
      <svg className="dc-season-peek is-right" viewBox="0 0 24 29">
        <Egg base="#a5ddc0" stripe="#f2a7c3" />
      </svg>
      <svg className="dc-season-peek is-bottom" viewBox="0 0 24 29">
        <Egg base="#f6e3a1" stripe="#f2a7c3" />
      </svg>
    </>
  ),
  halloween: (
    <>
      <svg className="dc-season-web" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M120 0L0 14M120 0L22 62M120 0L62 100M120 0l-12 120" />
        <path d="M84 4c2 6 0 12-6 22 10 2 16 6 22 12 4-4 8-4 15-2M50 8c4 10 0 22-10 42 18 2 30 10 40 24 8-6 18-8 31-4M18 12c6 14 2 30-8 56" />
      </svg>
      <svg className="dc-season-bats" viewBox="0 0 220 60" fill="currentColor">
        <Bat />
        <g transform="translate(80 22) scale(.7)">
          <Bat />
        </g>
        <g transform="translate(150 4) scale(.5)">
          <Bat />
        </g>
      </svg>
    </>
  ),
};

export const SeasonBackdrop = ({ id }: { id: SeasonId }) => BACKDROPS[id] ?? null;
