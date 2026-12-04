// @vitest-environment jsdom
/**
 * P4.1 — the onion-skin ghost overlay is rendered at exactly 30% opacity
 * when visible. The toggle itself lives in TelemetryBar; this component only
 * honors the `ghostVisible` prop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import ViewfinderPane, {
  GHOST_OPACITY,
  type ViewfinderHandle,
} from "@/components/ViewfinderPane";

const frame = new Uint8Array([0x52, 0x49, 0x46, 0x46]).buffer;

beforeEach(() => {
  // jsdom does not implement object URLs; install simple stand-ins.
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => "blob:ghost"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: undefined,
  });
  vi.restoreAllMocks();
});

describe("P4.1 Ghost Opacity", () => {
  it("renders the ghost overlay at exactly opacity 0.3", async () => {
    /**
     * Validates: Requirements P4.1
     */
    render(
      <ViewfinderPane
        repoId="test"
        ghostFrame={frame}
        onFrameCapture={() => {}}
      />
    );

    const ghost = await screen.findByTestId("ghost-overlay");
    expect(Number(ghost.style.opacity)).toBe(0.3);
    expect(ghost.style.opacity).toBe("0.3");
    expect(GHOST_OPACITY).toBe(0.3);
  });

  it("honors ghostVisible false and restores the overlay when true", async () => {
    const { rerender } = render(
      <ViewfinderPane
        repoId="test"
        ghostFrame={frame}
        ghostVisible
        onFrameCapture={() => {}}
      />
    );

    const ghost = await screen.findByTestId("ghost-overlay");
    expect(Number(ghost.style.opacity)).toBe(0.3);

    rerender(
      <ViewfinderPane
        repoId="test"
        ghostFrame={frame}
        ghostVisible={false}
        onFrameCapture={() => {}}
      />
    );
    expect(screen.queryByTestId("ghost-overlay")).toBeNull();

    rerender(
      <ViewfinderPane
        repoId="test"
        ghostFrame={frame}
        ghostVisible
        onFrameCapture={() => {}}
      />
    );
    const restored = await screen.findByTestId("ghost-overlay");
    expect(Number(restored.style.opacity)).toBe(0.3);
  });

  it("does not render a ghost when there is no HEAD frame", () => {
    render(
      <ViewfinderPane
        repoId="test"
        ghostFrame={null}
        onFrameCapture={() => {}}
      />
    );

    expect(screen.queryByTestId("ghost-overlay")).toBeNull();
  });

  it("attaches the getUserMedia stream after the video element mounts", async () => {
    const stream = {
      getTracks: () => [],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
      configurable: true,
      writable: true,
      value: null,
    });
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);

    render(
      <ViewfinderPane
        repoId="test"
        ghostFrame={null}
        onFrameCapture={() => {}}
      />
    );

    const video = (await screen.findByTestId("camera-feed")) as HTMLVideoElement;
    await waitFor(() => expect(video.srcObject).toBe(stream));
    expect(play).toHaveBeenCalled();
  });

  it("falls back to the DropZone when camera initialization stalls", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        // A permission prompt that never resolves.
        getUserMedia: vi.fn(() => new Promise<MediaStream>(() => {})),
      },
    });

    render(
      <ViewfinderPane
        repoId="test"
        ghostFrame={null}
        cameraTimeoutMs={25}
        onFrameCapture={() => {}}
      />
    );

    expect(await screen.findByTestId("dropzone")).toBeTruthy();
  });

  it("exposes capture() but returns false without a frame source", async () => {
    const ref = createRef<ViewfinderHandle>();
    render(
      <ViewfinderPane
        ref={ref}
        repoId="test"
        ghostFrame={null}
        onFrameCapture={() => {}}
      />
    );

    await screen.findByTestId("dropzone");
    await expect(ref.current?.capture()).resolves.toBe(false);
  });
});
