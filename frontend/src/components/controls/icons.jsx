// Bold directional arrow for the D-pad buttons. One shape, rotated per
// direction via CSS transform rather than duplicating the path four times.
export function ArrowIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="30"
      height="30"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <line x1="12" y1="19" x2="12" y2="6" />
      <polyline points="6 11 12 5 18 11" />
    </svg>
  );
}
