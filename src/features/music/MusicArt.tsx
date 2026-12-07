// Musik: Album-Cover und Künstlerbild mit Platzhalter (Bilder liegen im Cover-Ordner von DARKCORE).
import { useState } from "react";
import { Disc3, Mic2 } from "lucide-react";
import { coverUrl } from "../../lib/api";

export function AlbumArt({ file, size = 44, className }: { file: string | null | undefined; size?: number; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = file && failed !== file;
  return (
    <span className={["dc-art", className].filter(Boolean).join(" ")} style={{ width: size, height: size }}>
      {show ? <img src={coverUrl(file)} alt="" draggable={false} onError={() => setFailed(file)} /> : <Disc3 aria-hidden />}
    </span>
  );
}

export function ArtistImage({ file, size = 40 }: { file: string | null | undefined; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = file && failed !== file;
  return (
    <span className="dc-art is-round" style={{ width: size, height: size }}>
      {show ? <img src={coverUrl(file)} alt="" draggable={false} onError={() => setFailed(file)} /> : <Mic2 aria-hidden />}
    </span>
  );
}
