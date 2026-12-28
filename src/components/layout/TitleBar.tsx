// Eigene Titelleiste (das Windows-Standardfenster ist ausgeblendet).
// `data-tauri-drag-region` = hier kann das Fenster gezogen werden; Doppelklick maximiert.
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PictureInPicture2, Search, Square, X } from "lucide-react";
import { isTauri } from "../../lib/api";
import { usePalette } from "../../features/palette/CommandPalette";
import { useMini } from "../../lib/store/mini";
import { Logo } from "./Logo";
import { CORE_LOGO_SETTING } from "../../features/ranks/coreSettings";
import { useCoreAwake } from "../../lib/store/rank";
import { useSetting } from "../../lib/store/settings";
import { SeasonBadge } from "../../features/season/SeasonDeco";
import { t } from "../../lib/i18n";

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const inApp = isTauri();
  const logo = useSetting(CORE_LOGO_SETTING, "1") !== "0";
  const awake = useCoreAwake() && logo;

  useEffect(() => {
    if (!inApp) return;
    const win = getCurrentWindow();
    const sync = () => void win.isMaximized().then(setMaximized);
    sync();
    const unlisten = win.onResized(sync);
    return () => {
      void unlisten.then((off) => off());
    };
  }, [inApp]);

  const win = inApp ? getCurrentWindow() : null;
  const openPalette = usePalette((s) => s.setOpen);
  const mini = useMini();
  useEffect(() => {
    void useMini.getState().init();
  }, []);

  return (
    <header className="dc-titlebar" data-tauri-drag-region>
      <div className={awake ? "dc-titlebar__brand is-awake" : "dc-titlebar__brand"} title={awake ? "CORE" : undefined} data-tauri-drag-region>
        <Logo size={18} awake={awake} />
        <span className="dc-titlebar__name" data-tauri-drag-region>
          DARK<b>CORE</b>
        </span>
        <SeasonBadge size={20} />
      </div>

      <button className="dc-titlebar__search" onClick={() => openPalette(true)} title={t("Befehlspalette (Strg+K)")}>
        <Search />
        <span>{t("Suchen …")}</span>
        <kbd>Strg K</kbd>
      </button>

      {inApp && (
        <div className="dc-titlebar__controls">
          <button
            aria-label={mini.open ? t("Mini-Modus schließen") : t("Mini-Modus öffnen")}
            title={mini.open ? t("Mini-Modus schließen") : t("Mini-Modus öffnen")}
            className={mini.open ? "is-on" : undefined}
            onClick={() => void mini.toggle()}
          >
            <PictureInPicture2 />
          </button>
          <button aria-label={t("Minimieren")} onClick={() => void win?.minimize()}>
            <Minus />
          </button>
          <button
            aria-label={maximized ? t("Wiederherstellen") : t("Maximieren")}
            onClick={() => void win?.toggleMaximize()}
          >
            {maximized ? <Copy className="dc-flip" /> : <Square />}
          </button>
          <button aria-label={t("Schließen")} className="dc-titlebar__close" onClick={() => void win?.close()}>
            <X />
          </button>
        </div>
      )}
    </header>
  );
}
