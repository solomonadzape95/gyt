"use client";

type ModeSwitchProps = {
  mode: "commit" | "diff";
  onChange: (mode: "commit" | "diff") => void;
};

/** Two-position hardware switch. */
export default function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  return (
    <div
      className="inline-flex h-7 items-stretch border border-border"
      role="group"
      aria-label="Mode"
      data-testid="mode-switch"
    >
      {(["commit", "diff"] as const).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          aria-pressed={mode === value}
          className={[
            "px-2.5 text-[10px] uppercase tracking-wide transition-colors",
            mode === value
              ? "bg-text text-black"
              : "text-muted hover:text-text",
          ].join(" ")}
        >
          {value}
        </button>
      ))}
    </div>
  );
}
