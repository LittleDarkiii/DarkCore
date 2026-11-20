interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** Ein/Aus-Schalter (barrierefrei als „switch“). */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={checked ? "dc-toggle is-on" : "dc-toggle"}
      onClick={() => onChange(!checked)}
    >
      <span className="dc-toggle__track">
        <span className="dc-toggle__thumb" />
      </span>
      <span className="dc-toggle__label">{label}</span>
    </button>
  );
}
