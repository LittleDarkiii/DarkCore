// Eigene Titelleiste (das Windows-Standardfenster ist ausgeblendet).
// `data-tauri-drag-region` = hier kann das Fenster gezogen werden; Doppelklick maximiert.
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { isTauri } from "../../lib/api";
import { Logo } from "./Logo";
import { t } from "../../lib/i18n";

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const inApp = isTauri();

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

  return (
    <header className="dc-titlebar" data-tauri-drag-region>
      <div className="dc-titlebar__brand" data-tauri-drag-region>
        <Logo size={18} />
        <span className="dc-titlebar__name" data-tauri-drag-region>
          DARK<b>CORE</b>
        </span>
      </div>

      {inApp && (
        <div className="dc-titlebar__controls">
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
