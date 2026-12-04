"use client";

import GhostToggle from "@/components/GhostToggle";
import {
  BranchIcon,
  CameraIcon,
  UploadIcon,
} from "@/components/icons";
import { shortSha } from "@/lib/format";
import type { ViewfinderSource } from "@/types/hud";

type TelemetryBarProps = {
  repoName: string;
  branch: string;
  sha: string | null;
  source: ViewfinderSource;
  hasGhost: boolean;
  ghostVisible: boolean;
  onToggleGhost: () => void;
  onOpenLog: () => void;
};

const SOURCE_LABEL: Record<ViewfinderSource, { text: string; tone: string }> = {
  camera: { text: "REC", tone: "text-rec" },
  upload: { text: "UPLOAD", tone: "text-muted" },
  starting: { text: "INIT", tone: "text-muted" },
};

/** Camera-monitor telemetry strip. The only place branch/SHA live in the HUD. */
export default function TelemetryBar({
  repoName,
  branch,
  sha,
  source,
  hasGhost,
  ghostVisible,
  onToggleGhost,
  onOpenLog,
}: TelemetryBarProps) {
  const status = SOURCE_LABEL[source];

  return (
    <header
      className="col-span-full flex h-7 shrink-0 items-center gap-2 border-b border-border bg-canvas px-3 font-mono text-[11px]"
      data-testid="telemetry-bar"
    >
      <span className={`flex shrink-0 items-center gap-1 ${status.tone}`}>
        {source === "camera" ? (
          <CameraIcon size={10} />
        ) : source === "upload" ? (
          <UploadIcon size={10} />
        ) : (
          <span aria-hidden>○</span>
        )}
        {status.text}
      </span>
      <span className="h-3 w-px shrink-0 bg-border" aria-hidden />
      <span className="hidden truncate font-sans text-[12px] font-medium tracking-tight text-text sm:inline">
        {repoName}
      </span>
      <span className="hidden h-3 w-px shrink-0 bg-border sm:inline" aria-hidden />
      <span className="hidden shrink-0 text-muted sm:inline">branch</span>
      <BranchIcon size={10} className="shrink-0 text-muted" />
      <span className="shrink-0 text-text">{branch}</span>
      <span className="hidden shrink-0 text-muted sm:inline">head</span>
      <span className="shrink-0 text-sha" title={sha ?? "No commits"}>
        {shortSha(sha)}
      </span>

      <span className="flex-1" />

      {hasGhost && (
        <GhostToggle visible={ghostVisible} onToggle={onToggleGhost} />
      )}
      <button
        type="button"
        onClick={onOpenLog}
        className="shrink-0 border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted transition-colors hover:border-muted hover:text-text"
      >
        LOG →
      </button>
    </header>
  );
}
