import { useState } from "react";
import { fileUrl } from "../../lib/api";

interface GameCoverProps {
  name: string;
  coverPath: string | null;
  className?: string;
}

/** Spielcover. Ohne Bild (oder wenn es fehlt) wird ein schlichtes Platzhalter-Motiv mit Initialen gezeigt. */
export function GameCover({ name, coverPath, className }: GameCoverProps) {
  const [failed, setFailed] = useState(false);
  const cls = ["dc-cover", className].filter(Boolean).join(" ");

  if (coverPath && !failed) {
    return (
      <div className={cls}>
        <img src={fileUrl(coverPath)} alt="" draggable={false} onError={() => setFailed(true)} />
      </div>
    );
  }

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <div className={`${cls} dc-cover--fallback`}>
      <span>{initials || "?"}</span>
    </div>
  );
}
