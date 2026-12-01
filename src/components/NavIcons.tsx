/** Line icons for the bottom bar (24×24, use currentColor). */
const common = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function CartIcon() {
  return (
    <svg {...common}>
      <path d="M3 4h2.2l2.1 10.2a1.6 1.6 0 0 0 1.6 1.3h8.3a1.6 1.6 0 0 0 1.6-1.2L20.5 8H6.1" />
      <circle cx="9.5" cy="19.5" r="1.3" />
      <circle cx="17" cy="19.5" r="1.3" />
    </svg>
  );
}

/** Cinema clapperboard. */
export function AdIcon() {
  return (
    <svg {...common}>
      <rect x="3" y="10" width="18" height="10.5" rx="2" />
      <g transform="rotate(-14 3.5 10)">
        <rect x="3" y="5.6" width="18" height="4.4" rx="1.2" />
        <path d="M8.4 5.6 6.4 10M13.6 5.6 11.6 10M18.8 5.6 16.8 10" />
      </g>
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.8" r="0.6" fill="currentColor" />
    </svg>
  );
}
