"use client";

import type { HudDrawerTab } from "@/types/hud";

type DrawerTabsProps = {
  tab: HudDrawerTab;
  onChange: (tab: HudDrawerTab) => void;
  patchCount: number;
};

export default function DrawerTabs({
  tab,
  onChange,
  patchCount,
}: DrawerTabsProps) {
  return (
    <nav
      className="flex h-9 shrink-0 items-stretch border-b border-border bg-canvas font-mono"
      data-testid="drawer-tabs"
    >
      {(
        [
          ["patch", `PATCH (${patchCount})`],
          ["raw", "RAW"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          aria-pressed={tab === value}
          className={[
            "border-b px-3 text-[10px] uppercase tracking-wide transition-colors",
            tab === value
              ? "border-text text-text"
              : "border-transparent text-muted hover:text-text",
          ].join(" ")}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
