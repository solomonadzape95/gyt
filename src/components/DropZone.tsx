"use client";

import { useCallback, useRef, useState } from "react";
import { compressToWebP } from "@/lib/imageUtils";

const DEFAULT_ACCEPT = "image/webp,image/jpeg,image/png";

type DropZoneProps = {
  onFile: (file: File) => void;
  accept?: string;
  disabled?: boolean;
};

function accepted(type: string): boolean {
  return DEFAULT_ACCEPT.split(",").includes(type);
}

/**
 * Desktop fallback: dashed drop-zone that converts JPEG/PNG uploads to WebP
 * before handing the file to the parent.
 */
export default function DropZone({
  onFile,
  accept = DEFAULT_ACCEPT,
  disabled = false,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0];
      if (!file) return;

      if (!accepted(file.type)) {
        setError("UNSUPPORTED FORMAT — USE WEBP, JPEG, OR PNG");
        return;
      }

      setError(null);
      setConverting(true);
      try {
        if (file.type === "image/webp") {
          onFile(file);
        } else {
          const buffer = await compressToWebP(file);
          const webp = new File([buffer], "frame.webp", {
            type: "image/webp",
          });
          onFile(webp);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message.toUpperCase() : "CONVERSION FAILED"
        );
      } finally {
        setConverting(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [onFile]
  );

  return (
    <div className="flex w-full items-center justify-center p-4">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-testid="dropzone"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled) void handleFiles(event.dataTransfer.files);
        }}
        className={[
          "flex min-h-[9rem] w-full max-w-xs cursor-pointer flex-col",
          "items-center justify-center gap-2 border border-dashed p-4",
          "text-center transition-colors",
          dragging
            ? "border-added bg-added/5"
            : "border-muted/60 bg-canvas/70 hover:border-muted",
          disabled ? "cursor-not-allowed opacity-50" : "",
        ].join(" ")}
      >
        <span className="font-mono text-[10px] uppercase tracking-wide text-text">
          DROP FRAME OR CLICK TO UPLOAD
        </span>
        <span className="font-mono text-[9px] uppercase tracking-wide text-muted">
          webp · jpeg · png
        </span>
        {converting && (
          <span className="font-mono text-[10px] uppercase tracking-wide text-moved">
            CONVERTING TO WEBP…
          </span>
        )}
        {error && (
          <span className="font-mono text-[10px] uppercase tracking-wide text-missing">
            {error}
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          data-testid="dropzone-input"
          onChange={(event) => void handleFiles(event.target.files)}
        />
      </div>
    </div>
  );
}
