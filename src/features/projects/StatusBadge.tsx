// Project Manager: farbiges Status-Etikett (Farbe + Symbol + Text).
import type { ProjectStatus } from "../../lib/types";
import { STATUS_INFO } from "./meta";

export function StatusBadge({ status, size = "md" }: { status: ProjectStatus; size?: "sm" | "md" }) {
  const { label, icon: Icon } = STATUS_INFO[status];
  return (
    <span className={`dc-prj-status is-st-${status}${size === "sm" ? " is-sm" : ""}`}>
      <Icon aria-hidden />
      {label}
    </span>
  );
}
