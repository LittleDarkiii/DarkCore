import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "../../lib/i18n";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

/** Offene Dialoge, oberster zuletzt. Esc schließt nur den obersten (wichtig bei Dialog-im-Dialog). */
const stack: string[] = [];

/** Dialogfenster über der App. Schließt mit Esc oder Klick auf den dunklen Hintergrund. */
export function Modal({ open, title, onClose, children, footer, width = 560 }: ModalProps) {
  const id = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    stack.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === id) {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(id), 1);
    };
  }, [open, id]);

  if (!open) return null;

  return createPortal(
    <div className="dc-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dc-modal__panel" style={{ width }} role="dialog" aria-modal aria-label={title}>
        <header className="dc-modal__head">
          <h2>{title}</h2>
          <button className="dc-iconbtn" aria-label={t("Schließen")} onClick={onClose}>
            <X />
          </button>
        </header>
        <div className="dc-modal__body">{children}</div>
        {footer && <footer className="dc-modal__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
