interface PipeDeckLogoProps {
  size?: number;
  className?: string;
}

export function PipeDeckLogo({ size = 28, className }: PipeDeckLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="7.25"
        stroke="white"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      {/* Upper pipeline track: build -> test */}
      <path d="M11.5 11H20.5" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
      {/* Branch curve down to deploy stage */}
      <path
        d="M13.5 11C15.5 11 15.5 21 18 21H20.5"
        stroke="white"
        strokeOpacity="0.82"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Deck baseline accent */}
      <path
        d="M8.5 21H12"
        stroke="white"
        strokeOpacity="0.45"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Stage nodes */}
      <circle cx="9.5" cy="11" r="2.6" fill="white" />
      <circle cx="22.5" cy="11" r="2.6" fill="white" />
      <circle cx="22.5" cy="21" r="2.6" fill="white" />
    </svg>
  );
}
