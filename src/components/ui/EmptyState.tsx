import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
  compact?: boolean;
}

/** Wird gezeigt, wenn (noch) keine Daten vorhanden sind – statt erfundener Beispielwerte. */
export function EmptyState({ icon, title, text, action, compact }: EmptyStateProps) {
  return (
    <div className={compact ? "dc-empty dc-empty--compact" : "dc-empty"}>
      {icon && <div className="dc-empty__icon">{icon}</div>}
      <p className="dc-empty__title">{title}</p>
      {text && <p className="dc-empty__text">{text}</p>}
      {action && <div className="dc-empty__action">{action}</div>}
    </div>
  );
}
