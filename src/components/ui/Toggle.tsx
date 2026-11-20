interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Beschriftung nur für Screenreader (z. B. wenn der Name schon daneben steht) */
  hideLabel?: boolean;
  disabled?: boolean;
}

/** Ein/Aus-Schalter (barrierefrei als „switch“). */
export function Toggle({ checked, onChange, label, hideLabel, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={hideLabel ? label : undefined}
      disabled={disabled}
      className={checked ? "dc-toggle is-on" : "dc-toggle"}
      onClick={() => onChange(!checked)}
    >
      <span className="dc-toggle__track">
        <span className="dc-toggle__thumb" />
      </span>
      {!hideLabel && <span className="dc-toggle__label">{label}</span>}
    </button>
  );
}
