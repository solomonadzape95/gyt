"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import DropZone from "@/components/DropZone";
import { compressToWebP } from "@/lib/imageUtils";
import type { MediaInfo } from "@/lib/mediaLayout";
import type { ViewfinderSource } from "@/types/hud";

export const GHOST_OPACITY = 0.3;

export type ViewfinderHandle = {
  /** Capture the live video (or use the uploaded frame). */
  capture: () => Promise<boolean>;
};

type ViewfinderPaneProps = {
  repoId: string;
  onFrameCapture: (frame: ArrayBuffer) => void | Promise<void>;
  /** HEAD frame.webp, rendered as the 30% onion-skin ghost. */
  ghostFrame?: ArrayBuffer | null;
  /** Show the onion-skin overlay. The toggle lives in TelemetryBar. */
  ghostVisible?: boolean;
  /** Reports the displayed media's aspect and object-fit mode for HUD mapping. */
  onMediaInfoChange?: (info: MediaInfo | null) => void;
  /** Reports which frame source is currently live. */
  onSourceChange?: (source: ViewfinderSource) => void;
  /** Fall back to the upload drop-zone if camera init stalls. 0 disables. */
  cameraTimeoutMs?: number;
};

const ViewfinderPane = forwardRef<ViewfinderHandle, ViewfinderPaneProps>(
  function ViewfinderPane(
    {
      repoId,
      onFrameCapture,
      ghostFrame,
      ghostVisible = true,
      onMediaInfoChange,
      onSourceChange,
      cameraTimeoutMs = 4000,
    },
    ref
  ) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const previewUrlRef = useRef<string | null>(null);

    const [source, setSource] = useState<ViewfinderSource>("starting");
    const [uploadedFrame, setUploadedFrame] = useState<ArrayBuffer | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [ghostUrl, setGhostUrl] = useState<string | null>(null);
    const [videoInfo, setVideoInfo] = useState<MediaInfo | null>(null);
    const [uploadInfo, setUploadInfo] = useState<MediaInfo | null>(null);
    const [ghostInfo, setGhostInfo] = useState<MediaInfo | null>(null);
    const [error, setError] = useState<string | null>(null);

    // ── Camera lifecycle ────────────────────────────────────────────────────
    useEffect(() => {
      let cancelled = false;
      let stream: MediaStream | null = null;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

      async function startCamera() {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          if (!cancelled) setSource("upload");
          return;
        }

        if (cameraTimeoutMs > 0) {
          fallbackTimer = setTimeout(() => {
            if (!cancelled && !streamRef.current) setSource("upload");
          }, cameraTimeoutMs);
        }

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
          });
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          if (cancelled) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }

          streamRef.current = stream;
          setSource("camera");
        } catch {
          if (fallbackTimer) clearTimeout(fallbackTimer);
          if (!cancelled) setSource("upload");
        }
      }

      void startCamera();

      return () => {
        cancelled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        stream?.getTracks().forEach((track) => track.stop());
      };
    }, [cameraTimeoutMs]);

    // The <video> element only mounts once source === "camera", so attach the
    // stream after that render rather than inside the getUserMedia promise.
    useEffect(() => {
      if (source !== "camera") return;
      const video = videoRef.current;
      const stream = streamRef.current;
      if (!video || !stream) return;

      video.srcObject = stream;
      void video.play().catch(() => {
        // Autoplay may be blocked; the stream still renders.
      });
    }, [source]);

    // ── Ghost overlay object URL ────────────────────────────────────────────
    useEffect(() => {
      setGhostInfo(null);
      if (!ghostFrame) {
        setGhostUrl(null);
        return;
      }

      const blob = new Blob([ghostFrame], { type: "image/webp" });
      const url = URL.createObjectURL(blob);
      setGhostUrl(url);
      return () => URL.revokeObjectURL(url);
    }, [ghostFrame]);

    const mediaInfo = useMemo(
      () => uploadInfo ?? videoInfo ?? ghostInfo,
      [uploadInfo, videoInfo, ghostInfo]
    );

    useEffect(() => {
      onMediaInfoChange?.(mediaInfo);
    }, [mediaInfo, onMediaInfoChange]);

    useEffect(() => {
      onSourceChange?.(source);
    }, [source, onSourceChange]);

    // ── Upload fallback ─────────────────────────────────────────────────────
    const handleFile = useCallback(async (file: File) => {
      try {
        const frame = await file.arrayBuffer();
        setUploadedFrame(frame);
        setUploadInfo(null);
        setError(null);

        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        const url = URL.createObjectURL(file);
        previewUrlRef.current = url;
        setPreviewUrl(url);
      } catch (err) {
        setError(
          err instanceof Error ? err.message.toUpperCase() : "UPLOAD FAILED"
        );
      }
    }, []);

    useEffect(() => {
      return () => {
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
          previewUrlRef.current = null;
        }
      };
    }, []);

    // ── Imperative capture ──────────────────────────────────────────────────
    useImperativeHandle(
      ref,
      () => ({
        capture: async () => {
          setError(null);

          if (
            source === "camera" &&
            videoRef.current &&
            videoRef.current.videoWidth > 0
          ) {
            try {
              const frame = await compressToWebP(videoRef.current);
              await onFrameCapture(frame);
              return true;
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message.toUpperCase()
                  : "CAPTURE FAILED"
              );
              return false;
            }
          }

          if (uploadedFrame) {
            await onFrameCapture(uploadedFrame.slice(0));
            return true;
          }

          return false;
        },
      }),
      [source, uploadedFrame, onFrameCapture]
    );

    return (
      <section
        className="relative h-full w-full overflow-hidden bg-black"
        data-testid="viewfinder"
        data-repo-id={repoId}
      >
        {source === "camera" && (
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            muted
            playsInline
            data-testid="camera-feed"
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              if (video.videoWidth > 0 && video.videoHeight > 0) {
                setVideoInfo({
                  mediaWidth: video.videoWidth,
                  mediaHeight: video.videoHeight,
                  fit: "cover",
                });
              }
            }}
          />
        )}

        {source === "upload" && (
          <div className="flex h-full w-full items-center justify-center bg-canvas">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Uploaded frame"
                className="h-full w-full object-contain"
                data-testid="uploaded-preview"
                onLoad={(event) => {
                  const image = event.currentTarget;
                  if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                    setUploadInfo({
                      mediaWidth: image.naturalWidth,
                      mediaHeight: image.naturalHeight,
                      fit: "contain",
                    });
                  }
                }}
              />
            ) : (
              <div className="relative z-30 flex h-full w-full items-end justify-center pb-4">
                <DropZone onFile={(file) => void handleFile(file)} />
              </div>
            )}
          </div>
        )}

        {source === "starting" && (
          <div className="flex h-full w-full items-center justify-center bg-canvas font-mono text-[11px] uppercase tracking-wide text-muted">
            INITIALIZING OPTICS…
          </div>
        )}

        {ghostUrl && source !== "camera" && !previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ghostUrl}
            alt="HEAD frame"
            data-testid="head-frame"
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          />
        )}

        {ghostUrl && ghostVisible && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ghostUrl}
            alt="HEAD frame ghost overlay"
            data-testid="ghost-overlay"
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            style={{ opacity: GHOST_OPACITY }}
            onLoad={(event) => {
              const image = event.currentTarget;
              if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                setGhostInfo({
                  mediaWidth: image.naturalWidth,
                  mediaHeight: image.naturalHeight,
                  fit: "contain",
                });
              }
            }}
          />
        )}

        {error && (
          <div
            role="alert"
            className="absolute inset-x-3 bottom-3 z-30 border border-missing bg-canvas px-3 py-2 font-mono text-[10px] uppercase tracking-wide text-missing"
          >
            {error}
          </div>
        )}
      </section>
    );
  }
);

export default ViewfinderPane;
