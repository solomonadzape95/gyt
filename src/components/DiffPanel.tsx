"use client";

import {
  DIFF_SYMBOLS,
  changedObjects,
  formatBbox,
  isWorkingTreeClean,
} from "@/lib/diff";
import type { ObjectStatus, SceneObject } from "@/types/scene";

type DiffPanelProps = {
  objects?: SceneObject[];
  resolvedIds?: Set<string>;
  onResolve?: (id: string) => void;
  /** Read-only mode: pretty-printed JSON instead of diff lines. */
  json?: string;
};

const STATUS_CLASS: Record<ObjectStatus, string> = {
  added: "text-added",
  missing: "text-missing",
  moved: "text-moved",
  present: "text-present",
};

/**
 * Content-only terminal diff. Each changed object is one clickable line; lines
 * dim to 40% once resolved. Shows "$ working tree clean" when every change
 * has been resolved (P4.4).
 */
export default function DiffPanel({
  objects = [],
  resolvedIds = new Set(),
  onResolve,
  json,
}: DiffPanelProps) {
  const changed = changedObjects(objects);
  const clean = isWorkingTreeClean(objects, resolvedIds);

  if (json !== undefined) {
    return (
      <pre
        data-testid="diff-json"
        className="m-0 h-full min-h-0 w-full overflow-auto whitespace-pre-wrap bg-transparent p-3 font-mono text-[12px] text-text"
        style={{ lineHeight: 1.35 }}
      >
        {json}
      </pre>
    );
  }

  return (
    <pre
      data-testid="diff-lines"
      className="m-0 h-full min-h-0 w-full overflow-auto whitespace-pre-wrap bg-transparent p-0 font-mono text-[12px]"
      style={{ lineHeight: 1.35 }}
    >
      {changed.map((object) => {
        const resolved = resolvedIds.has(object.id);
        const line = `${DIFF_SYMBOLS[object.status]} ${object.id} ${object.label} @ ${object.zone}  bbox:${formatBbox(object.bbox)}`;
        return (
          <button
            key={object.id}
            type="button"
            onClick={() => onResolve?.(object.id)}
            data-testid={`diff-line-${object.id}`}
            data-status={object.status}
            title={resolved ? "Resolved — click to reopen" : "Click to resolve"}
            className={`block w-full border-0 bg-transparent px-3 py-0.5 text-left whitespace-pre-wrap transition-opacity hover:bg-surface ${STATUS_CLASS[object.status]}`}
            style={{ opacity: resolved ? 0.4 : 1 }}
          >
            {line}
          </button>
        );
      })}

      {changed.length === 0 && (
        <span className="block px-3 text-muted">
          no changes detected in this frame
        </span>
      )}

      {clean && (
        <span
          data-testid="working-tree-clean"
          className="mt-2 block px-3 text-added"
        >
          $ working tree clean
        </span>
      )}
    </pre>
  );
}
