// Hintergrundbild (eigenes Bild oder Cover eines Spiels), mit Abdunkeln und Unschärfe – auf dem Dashboard
// oder in allen Bereichen. Liegt im Scrollbereich ganz oben, bleibt beim Scrollen stehen, hinter dem Inhalt.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { coverUrl } from "../../lib/api";
import { useGames } from "../../lib/store/games";
import { useSettings } from "../../lib/store/settings";
import { readLook } from "./look";
import "./dashboard.css";

export function DashBackground() {
  const look = readLook(useSettings((s) => s.values));
  const onDashboard = useLocation().pathname === "/";
  const games = useGames((s) => s.games);
  const [host, setHost] = useState<HTMLElement | null>(null);

  const bg = look.background;
  const wanted = look.everywhere || onDashboard;
  const cover = bg.kind === "file" ? bg.file : bg.kind === "game" ? (games.find((g) => g.id === bg.gameId)?.coverPath ?? null) : null;
  const file = wanted ? cover : null;

  // Platz ganz oben im Scrollbereich (.dc-main) anlegen – nur solange ein Bild gewählt ist
  useEffect(() => {
    const main = document.querySelector<HTMLElement>(".dc-main");
    if (!main || !file) return;
    const el = document.createElement("div");
    el.className = "dc-dashbg-host";
    main.prepend(el);
    main.classList.add("has-dashbg");
    setHost(el);
    return () => {
      main.classList.remove("has-dashbg");
      el.remove();
      setHost(null);
    };
  }, [file]);

  if (!host || !file) return null;
  return createPortal(
    <div className="dc-dashbg" aria-hidden>
      <div
        className="dc-dashbg__img"
        style={{
          backgroundImage: `url("${coverUrl(file)}")`,
          filter: look.blur ? `blur(${look.blur}px)` : undefined,
          transform: look.blur ? "scale(1.06)" : undefined,
        }}
      />
      <div className="dc-dashbg__shade" style={{ opacity: look.dim / 100 }} />
    </div>,
    host,
  );
}
