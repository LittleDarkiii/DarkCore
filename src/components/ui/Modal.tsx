import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

/** Dialogfenster über der App. Schließt mit Esc oder Klick auf den dunklen Hintergrund. */
export function Modal({ open, title, onClose, children, footer, width = 560 }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="dc-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dc-modal__panel" style={{ width }} role="dialog" aria-modal aria-label={title}>
        <header className="dc-modal__head">
          <h2>{title}</h2>
          <button className="dc-iconbtn" aria-label="Schließen" onClick={onClose}>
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
