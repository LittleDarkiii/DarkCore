/** DARKCORE-Logo als Vektorgrafik (gleiches Motiv wie das App-Icon). */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="180 140 664 744" aria-hidden data-tauri-drag-region>
      <path
        d="M512 150 L826 331 L826 560 L742 608 L742 380 L512 247 L282 380 L282 644 L512 777 L640 703 L724 751 L512 874 L198 693 L198 331 Z"
        fill="var(--dc-accent)"
      />
      <path d="M512 380 L626 446 L626 578 L512 644 L398 578 L398 446 Z" fill="#fff" />
    </svg>
  );
}
