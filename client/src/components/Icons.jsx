import React from 'react';

const iconProps = {
  width: 17,
  height: 17,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
};

/** Distinctive TrustDesk architectural crest (navy medallion, ivory shield, antique-gold check) */
export function BrandMark({ size = 34 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="9" fill="#162742" stroke="#CFA95F" strokeOpacity="0.45" strokeWidth="1" />
      <path
        d="M20 7.5L30 11.8V19.3C30 25.5 25.7 30.2 20 32.5C14.3 30.2 10 25.5 10 19.3V11.8L20 7.5Z"
        stroke="#F6F3EC"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 11.2L26.8 14.1V19.2C26.8 23.6 23.8 27 20 28.6C16.2 27 13.2 23.6 13.2 19.2V14.1L20 11.2Z"
        fill="#0E1929"
        stroke="#CFA95F"
        strokeOpacity="0.55"
        strokeWidth="0.9"
      />
      <path
        d="M16.1 19.9L18.9 22.7L24.2 17"
        stroke="#CFA95F"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function OverviewIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function EvaluateIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M12 3l7.5 3v5.5c0 5-3.2 8.7-7.5 10.5-4.3-1.8-7.5-5.5-7.5-10.5V6L12 3z" />
      <path d="M9 12.2l2 2 4-4.2" />
    </svg>
  );
}

export function QueueIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h10" />
    </svg>
  );
}

export function PairsIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="3" y="5" width="7.5" height="14" rx="1.5" />
      <rect x="13.5" y="5" width="7.5" height="14" rx="1.5" />
      <path d="M10.5 10h3M10.5 14h3" />
    </svg>
  );
}

export function RecordsIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
      <path d="M4.5 5.5v6.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V5.5" />
      <path d="M4.5 12v6.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V12" />
    </svg>
  );
}

export function MenuIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export function CloseIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  );
}

export function RefreshIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M20 11a8 8 0 1 0 1.3 4.4" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

export function SearchIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}

export function ChevronDownIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
