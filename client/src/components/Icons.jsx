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

/** Flat Modern Classic TrustDesk emblem (deep petrol, warm sand check, crisp frame) */
export function BrandMark({ size = 32 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="6" fill="#345B57" />
      <path
        d="M20 8L29.5 12V19.4C29.5 25.3 25.4 29.8 20 32C14.6 29.8 10.5 25.3 10.5 19.4V12L20 8Z"
        stroke="#F7F6F2"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M15.8 19.9L18.8 22.9L24.4 17.1"
        stroke="#E5CFA9"
        strokeWidth="2.1"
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

export function PlusIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ArrowLeftIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

export function LabIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M9 3h6M10 3v5.5L5.2 17.6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.8-2.9L14 8.5V3" />
      <path d="M7.5 15h9" />
    </svg>
  );
}
