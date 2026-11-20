import type { ReactNode } from "react";

interface FieldProps {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}

/** Beschriftung + Eingabe + optionaler Hinweis – einheitlich für alle Formulare. */
export function Field({ label, hint, required, children }: FieldProps) {
  return (
    <label className="dc-field">
      <span className="dc-field__label">
        {label}
        {required && <span className="dc-field__req">*</span>}
      </span>
      {children}
      {hint && <span className="dc-field__hint">{hint}</span>}
    </label>
  );
}
