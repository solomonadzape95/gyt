"use client";

import ModeSwitch from "@/components/ModeSwitch";
import ShutterButton from "@/components/ShutterButton";

type CommitBarProps = {
  mode: "commit" | "diff";
  onModeChange: (mode: "commit" | "diff") => void;
  onPrimary: () => void;
  primaryLabel: string;
  busy?: boolean;
};

/**
 * Fixed 72px bottom rail: mode switch on the left, shutter in the center,
 * empty right cell. Telemetry lives in the header bar instead.
 */
export default function CommitBar({
  mode,
  onModeChange,
  onPrimary,
  primaryLabel,
  busy = false,
}: CommitBarProps) {
  return (
    <div
      data-testid="commit-bar"
      className="absolute inset-x-0 bottom-0 z-30 grid h-[72px] shrink-0 grid-cols-3 items-center border-t border-border bg-canvas px-3"
    >
      <div className="flex items-center">
        <ModeSwitch mode={mode} onChange={onModeChange} />
      </div>

      <div className="flex items-center justify-center">
        <ShutterButton onPress={onPrimary} label={primaryLabel} busy={busy} />
      </div>

      <div aria-hidden />
    </div>
  );
}
