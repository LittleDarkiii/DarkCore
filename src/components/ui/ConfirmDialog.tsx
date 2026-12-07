import { useState } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";
import { t } from "../../lib/i18n";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

/** Sicherheitsabfrage vor endgültigen Aktionen wie Löschen. */
export function ConfirmDialog({ open, title, message, confirmLabel = t("Löschen"), onConfirm, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}</Button>
          <Button onClick={() => void confirm()} disabled={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="dc-text-secondary">{message}</p>
    </Modal>
  );
}
