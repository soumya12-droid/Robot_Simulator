// Minimal inline SVG icons for the telemetry strip. No icon library is
// installed in this project, and adding one for a handful of icons isn't
// warranted.
export function PositionIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 21s7-7.58 7-12a7 7 0 1 0-14 0c0 4.42 7 12 7 12z" />
      <circle cx="12" cy="9" r="2.4" />
    </svg>
  );
}

export function CompassIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7l2.2 4.8L12 17l-2.2-4.8z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SpeedIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 15a8 8 0 1 1 16 0" />
      <line x1="12" y1="15" x2="15.5" y2="10.2" />
      <circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function BatteryIcon({ level = 0, ...props }) {
  const clamped = Math.max(0, Math.min(100, level));
  const fillWidth = (14 * clamped) / 100;

  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="1.5" y="6" width="18" height="12" rx="2.5" />
      <rect x="20.5" y="9.5" width="2" height="5" rx="1" fill="currentColor" stroke="none" />
      <rect x="4" y="8.5" width={fillWidth} height="7" rx="1" fill="var(--accent)" stroke="none" />
    </svg>
  );
}

export function ChevronUpIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <polyline points="6 15 12 9 18 15" />
    </svg>
  );
}
