"use client";

import { LayersIcon } from "@/components/icons";

type GhostToggleProps = {
  visible: boolean;
  onToggle: () => void;
};

/**
 * Compact hardware-style control for the onion-skin HEAD frame.
 */
export default function GhostToggle({ visible, onToggle }: GhostToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={visible}
      data-testid="ghost-toggle"
      className={[
        "inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] uppercase tracking-wide transition-colors",
        visible
          ? "border-border text-text hover:border-muted"
          : "border-border text-muted hover:text-text",
      ].join(" ")}
    >
      <LayersIcon
        size={10}
        className={visible ? "text-moved" : "text-muted"}
      />
      {visible ? "GHOST 30%" : "GHOST OFF"}
    </button>
  );
}
