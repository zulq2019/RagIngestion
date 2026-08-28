import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 16) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

/* needle through a vector cluster — the mark */
export const Mark = ({ size = 26, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" {...p}>
    <rect x="1" y="1" width="30" height="30" rx="7" stroke="#2dd4bf" strokeWidth="1.6" />
    <circle cx="13" cy="19" r="2.6" fill="#2dd4bf" />
    <circle cx="22.5" cy="9.5" r="1.8" fill="#60a5fa" />
    <circle cx="9" cy="8.5" r="1.5" fill="#fbbf24" />
    <path d="M5.5 26.5 L26.5 5.5" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Bolt = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z" />
  </svg>
);

export const ClockIc = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7v5l3.2 2" />
  </svg>
);

export const Needle = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M4 20 18.5 5.5" />
    <circle cx="18.5" cy="5.5" r="2.2" />
    <path d="M4 20l2.5-.6L5.9 17 4 20Z" fill="currentColor" stroke="none" />
    <circle cx="9" cy="15" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const Shards = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
    <path d="M4 7l8 4 8-4M12 11v10" />
  </svg>
);

export const Gauge = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M4.5 18a8.5 8.5 0 1 1 15 0" />
    <path d="M12 14.5 16 9" />
    <circle cx="12" cy="15" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const Pulse = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M2.5 12h4l2.5-6.5L13.5 18l2.5-6h5.5" />
  </svg>
);

export const Doc = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M6 2.8h8l4 4V21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1Z" />
    <path d="M14 2.8v4h4M9 12h6M9 16h6" />
  </svg>
);

export const Stream = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M4 6h16M4 12h10M4 18h13" />
    <circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="20.5" cy="18" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const Check = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="m4.5 12.5 5 5L19.5 7" />
  </svg>
);

export const CacheIc = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
    <path d="M4.5 5.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
    <path d="M4.5 11.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
  </svg>
);

export const ArrowRun = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M4 12h14M13 6l6 6-6 6" />
  </svg>
);

export const Sort = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M7 4v16M7 4 4 7m3-3 3 3M17 20V4m0 16-3-3m3 3 3-3" />
  </svg>
);
