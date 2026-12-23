// Geschenkbox im Dashboard (nur während des Weihnachts-Specials): Gruß und ein Hintergrundbild, das dauerhaft bleibt.
import { useEffect, useState } from "react";
import { Check, ImageUp } from "lucide-react";
import { Button, Modal } from "../../components/ui";
import { t } from "../../lib/i18n";
import { useSetting, useSettings } from "../../lib/store/settings";
import { LOOK_KEYS } from "../dashboard/look";
import { WALLPAPERS } from "../dashboard/wallpapers";
import { GIFT_SETTING, isOpened } from "./gift";
import "./season.css";

/** So lange hebt sich der Deckel, dann erscheint der Gruß */
const LID_MS = 700;
const WALLPAPER = "special:christmas";

function Box() {
  return (
    <svg viewBox="0 0 120 120" className="dc-gift__box" aria-hidden>
      <ellipse cx="60" cy="110" rx="46" ry="6" fill="#000" opacity=".25" />
      <g className="dc-gift__shine">
        <path d="M60 58L28 4h16zM60 58L54 0h14zM60 58L78 4h16z" fill="#ffe08a" opacity=".35" />
        <path d="M42 34l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM80 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM62 12l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff1c4" />
      </g>
      <path d="M22 52h76v54a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4z" fill="#c93a3a" />
      <path d="M22 52h76v10H22z" fill="#8f2424" />
      <path d="M52 52h16v58H52z" fill="#f2c14e" />
      <g className="dc-gift__lid">
        <rect x="16" y="38" width="88" height="18" rx="3" fill="#f05252" />
        <path d="M52 38h16v18H52z" fill="#ffd873" />
        <path d="M60 38C44 40 30 34 34 22c4-10 20-4 26 16zM60 38c16 2 30-4 26-16-4-10-20-4-26 16z" fill="#f2c14e" />
        <path d="M58 37c-9 0-18-4-16-11 3-5 12 0 16 11zM62 37c9 0 18-4 16-11-3-5-12 0-16 11z" fill="#c98a1b" />
        <circle cx="60" cy="37" r="5.5" fill="#ffd873" />
      </g>
    </svg>
  );
}

export function ChristmasGift() {
  const saved = useSetting(GIFT_SETTING, "");
  const name = useSetting("user.name").trim();
  const background = useSetting(LOOK_KEYS.bg, "");
  const set = useSettings((s) => s.set);
  const [lifting, setLifting] = useState(false);
  const [reading, setReading] = useState(false);
  const opened = isOpened(saved, new Date());

  useEffect(() => {
    if (!lifting) return;
    const id = window.setTimeout(() => {
      setLifting(false);
      setReading(true);
    }, LID_MS);
    return () => window.clearTimeout(id);
  }, [lifting]);

  const open = () => {
    if (opened) return setReading(true);
    setLifting(true);
    void set(GIFT_SETTING, String(new Date().getFullYear()));
  };

  return (
    <>
      <button className={opened ? "dc-gift is-open" : "dc-gift"} onClick={open} disabled={lifting}>
        <Box />
        <span className="dc-gift__text">
          <b>{opened ? t("Frohe Weihnachten!") : t("Hier liegt ein Geschenk für dich")}</b>
          <span>{opened ? t("Dein Geschenk ist ausgepackt. Klicke, um den Gruß noch einmal zu lesen.") : t("Klicke auf die Box und pack es aus.")}</span>
        </span>
      </button>
      <Modal
        open={reading}
        title={t("Frohe Weihnachten!")}
        onClose={() => setReading(false)}
        width={620}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReading(false)}>
              {t("Schließen")}
            </Button>
            {background === WALLPAPER ? (
              <Button variant="secondary" icon={<Check />} disabled>
                {t("Ist dein Hintergrund")}
              </Button>
            ) : (
              <Button icon={<ImageUp />} onClick={() => void set(LOOK_KEYS.bg, WALLPAPER)}>
                {t("Als Hintergrund verwenden")}
              </Button>
            )}
          </>
        }
      >
        <div className="dc-gift__letter">
          <p>{name ? t("Hallo {name},", { name }) : t("Hallo,")}</p>
          <p>{t("danke, dass du DARKCORE benutzt. Ohne Leute wie dich, die es ausprobieren, weiterempfehlen und mir sagen, was noch fehlt, wäre es nur ein Projekt auf meinem Rechner.")}</p>
          <p>{t("Ich wünsche dir ruhige Feiertage, volle Lobbys und endlich Zeit für das Spiel, das du schon so lange anfangen wolltest.")}</p>
          <p className="dc-gift__sign">
            LittleDarkiii
            <small>{t("Entwickler von DARKCORE")}</small>
          </p>
          <figure>
            <img src={WALLPAPERS.christmas} alt="" draggable={false} />
            <figcaption>
              <b>{t("Winternacht")}</b>
              {t("Dieses Hintergrundbild gehört jetzt dir. Du findest es auch nach Weihnachten unter Customization.")}
            </figcaption>
          </figure>
        </div>
      </Modal>
    </>
  );
}
