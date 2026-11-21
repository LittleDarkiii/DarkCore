import { useState } from "react";
import { coverUrl } from "../../lib/api";

interface GameCoverProps {
  name: string;
  coverPath: string | null;
  className?: string;
}

/** Spielcover. Ohne Bild (oder wenn es fehlt) wird ein schlichtes Platzhalter-Motiv mit Initialen gezeigt. */
export function GameCover({ name, coverPath, className }: GameCoverProps) {
  // Merkt sich, WELCHES Bild nicht geladen werden konnte – ein neu gewähltes Cover wird wieder versucht.
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const failed = failedPath !== null && failedPath === coverPath;
  const cls = ["dc-cover", className].filter(Boolean).join(" ");

  if (coverPath && !failed) {
    return (
      <div className={cls}>
        <img src={coverUrl(coverPath)} alt="" draggable={false} onError={() => setFailedPath(coverPath)} />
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
