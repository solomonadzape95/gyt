type IconProps = {
  size?: number;
  className?: string;
};

function props({ size = 12, className = "" }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
    focusable: "false" as const,
  };
}

export function BranchIcon(input: IconProps) {
  return (
    <svg {...props(input)}>
      <circle cx="4" cy="3.5" r="1.5" />
      <circle cx="4" cy="12.5" r="1.5" />
      <circle cx="12" cy="12.5" r="1.5" />
      <path d="M4 5v6M5.5 7h3A3.5 3.5 0 0 1 12 10.5v.5" />
    </svg>
  );
}

export function CameraIcon(input: IconProps) {
  return (
    <svg {...props(input)}>
      <rect x="2" y="4.5" width="12" height="9" rx="1" />
      <path d="M6 4.5l1-2h2l1 2" />
      <circle cx="8" cy="9" r="2.5" />
    </svg>
  );
}

export function UploadIcon(input: IconProps) {
  return (
    <svg {...props(input)}>
      <path d="M8 10V3M5 6l3-3 3 3" />
      <path d="M3 11v2h10v-2" />
    </svg>
  );
}

export function DownloadIcon(input: IconProps) {
  return (
    <svg {...props(input)}>
      <path d="M8 3v7M5 7l3 3 3-3" />
      <path d="M3 12v2h10v-2" />
    </svg>
  );
}

export function LayersIcon(input: IconProps) {
  return (
    <svg {...props(input)}>
      <path d="M8 2l6 3-6 3-6-3 6-3Z" />
      <path d="M2 8l6 3 6-3" />
      <path d="M2 11l6 3 6-3" />
    </svg>
  );
}
