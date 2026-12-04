"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import CommitBar from "@/components/CommitBar";
import CornerBox from "@/components/CornerBox";
import DiffPanel from "@/components/DiffPanel";
import DrawerTabs from "@/components/DrawerTabs";
import HudOverlay from "@/components/HudOverlay";
import TelemetryBar from "@/components/TelemetryBar";
import ViewfinderPane, {
  type ViewfinderHandle,
} from "@/components/ViewfinderPane";
import { commitFrame } from "@/lib/commitFlow";
import { requestDiffScene } from "@/lib/diffFlow";
import { changedObjects } from "@/lib/diff";
import { getCurrentBranch, getHeadSha, readHead, readMeta } from "@/lib/git";
import { sceneUnifiedDiff } from "@/lib/sceneDiff";
import type { HudDrawerTab, ViewfinderSource } from "@/types/hud";
import type { MediaInfo } from "@/lib/mediaLayout";
import type { RepoMeta } from "@/types/repo";
import type { SceneJson } from "@/types/scene";

const EMPTY_RESOLVED = new Set<string>();

export default function SpacePage() {
  const router = useRouter();
  const params = useParams<{ repoId: string | string[] }>();
  const rawRepoId = params?.repoId;
  const repoId = Array.isArray(rawRepoId) ? rawRepoId[0] : rawRepoId;

  const viewfinderRef = useRef<ViewfinderHandle>(null);

  const [repo, setRepo] = useState<RepoMeta | null>(null);
  const [branch, setBranch] = useState("main");
  const [sha, setSha] = useState<string | null>(null);
  const [headScene, setHeadScene] = useState<SceneJson | null>(null);
  const [headFrame, setHeadFrame] = useState<ArrayBuffer | null>(null);
  const [diffScene, setDiffScene] = useState<SceneJson | null>(null);
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);

  const [source, setSource] = useState<ViewfinderSource>("starting");
  const [ghostVisible, setGhostVisible] = useState(true);
  const [drawerTab, setDrawerTab] = useState<HudDrawerTab>("patch");
  const [mode, setMode] = useState<"commit" | "diff">("commit");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!repoId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setMode("commit");
    setDiffScene(null);
    setResolvedIds(new Set());
    setHeadFrame(null);
    setHeadScene(null);
    setMediaInfo(null);
    setDrawerTab("patch");

    (async () => {
      try {
        const meta = await readMeta(repoId);
        if (!active) return;
        if (!meta) {
          setError("REPO NOT FOUND");
          return;
        }
        setRepo(meta);

        const [currentBranch, headSha, head] = await Promise.all([
          getCurrentBranch(repoId),
          getHeadSha(repoId),
          readHead(repoId),
        ]);
        if (!active) return;

        setBranch(currentBranch);
        setSha(headSha);
        setHeadScene(head?.scene ?? null);
        setHeadFrame(head?.frame ?? null);
        setGhostVisible(true);

        // A demo snapshot arrives with its diff statuses precomputed; open
        // straight into the HUD so the bounding boxes are visible on load.
        if (head?.scene.objects.some((object) => object.status !== "present")) {
          setDiffScene(head.scene);
          setDrawerTab("patch");
          setMode("diff");
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message.toUpperCase() : "LOAD FAILED"
        );
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [repoId]);

  const handleFrameCapture = useCallback(
    async (frame: ArrayBuffer) => {
      if (!repo || !repoId) return;
      setBusy(true);
      setError(null);

      try {
        if (mode === "commit") {
          const result = await commitFrame({
            repoId,
            preset: repo.spacePreset,
            vlmInstruction: repo.vlmInstruction,
            frame,
          });
          setSha(result.sha);
          setHeadScene(result.scene);
          setHeadFrame(frame.slice(0));
          setDiffScene(null);
          setResolvedIds(new Set());
          setDrawerTab("patch");
        } else {
          const head =
            headScene && headFrame
              ? { scene: headScene, frame: headFrame }
              : null;
          const scene = await requestDiffScene({
            preset: repo.spacePreset,
            vlmInstruction: repo.vlmInstruction,
            frame,
            head,
          });
          setDiffScene(scene);
          setResolvedIds(new Set());
          setDrawerTab("patch");
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message.toUpperCase() : "OPERATION FAILED"
        );
      } finally {
        setBusy(false);
      }
    },
    [repo, repoId, mode, headScene, headFrame]
  );

  const handlePrimary = useCallback(async () => {
    setError(null);
    const captured = await viewfinderRef.current?.capture();
    if (!captured) {
      setError("NO FRAME AVAILABLE — ALLOW CAMERA OR UPLOAD AN IMAGE");
    }
  }, []);

  const toggleResolved = useCallback((id: string) => {
    setResolvedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleGhost = useCallback(() => {
    setGhostVisible((visible) => !visible);
  }, []);

  const handleModeChange = useCallback((next: "commit" | "diff") => {
    setMode(next);
    setError(null);
    if (next === "commit") {
      // Commit mode shows the clean viewfinder, not a stale diff result.
      setDiffScene(null);
      setResolvedIds(new Set());
      setDrawerTab("patch");
    }
  }, []);

  const resolved = diffScene ? resolvedIds : EMPTY_RESOLVED;
  const diffObjects = useMemo(() => diffScene?.objects ?? [], [diffScene]);
  const patchCount = useMemo(
    () => (diffScene ? changedObjects(diffScene.objects).length : 0),
    [diffScene]
  );
  const rawDiff = useMemo(
    () =>
      headScene && diffScene ? sceneUnifiedDiff(headScene, diffScene) : null,
    [headScene, diffScene]
  );
  const rawHasChanges =
    rawDiff?.some((line) => line.kind !== "context") ?? false;

  if (loading) {
    return (
      <main className="flex h-[100dvh] items-center justify-center bg-canvas">
        <p className="font-mono text-[11px] uppercase tracking-wide text-muted">
          READING REPO…
        </p>
      </main>
    );
  }

  if (!repo || !repoId) {
    return (
      <main className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-canvas px-4">
        <p
          role="alert"
          className="border-l border-missing pl-2 font-mono text-[11px] uppercase tracking-wide text-missing"
        >
          {error ?? "REPO NOT FOUND"}
        </p>
        <Link
          href="/"
          className="border border-border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wide text-muted hover:text-text"
        >
          ← BACK TO DASHBOARD
        </Link>
      </main>
    );
  }

  return (
    <main
      className="relative grid h-[100dvh] grid-rows-[28px_55fr_45fr] overflow-hidden bg-canvas md:grid-cols-[3fr_2fr] md:grid-rows-[28px_minmax(0,1fr)]"
      data-testid="space-page"
    >
      <TelemetryBar
        repoName={repo.displayName}
        branch={branch}
        sha={sha}
        source={source}
        hasGhost={headFrame !== null}
        ghostVisible={ghostVisible}
        onToggleGhost={toggleGhost}
        onOpenLog={() => router.push(`/space/${repoId}/log`)}
      />

      {error && (
        <div
          role="alert"
          className="absolute inset-x-0 top-7 z-30 border-b border-missing bg-canvas px-3 py-1 font-mono text-[10px] uppercase tracking-wide text-missing"
        >
          {error}
        </div>
      )}

      <section className="relative min-h-0 border-b border-border md:border-b-0 md:border-r">
        <div className="absolute inset-x-0 bottom-[72px] top-0">
          <ViewfinderPane
            ref={viewfinderRef}
            repoId={repoId}
            ghostFrame={headFrame}
            ghostVisible={ghostVisible}
            onSourceChange={setSource}
            onFrameCapture={handleFrameCapture}
            onMediaInfoChange={setMediaInfo}
          />

          {diffScene && (
            <HudOverlay
              objects={diffObjects}
              resolvedIds={resolved}
              mediaInfo={mediaInfo}
              onObjectClick={toggleResolved}
            />
          )}

          <div className="pointer-events-none absolute inset-2 z-20 text-muted/40">
            <CornerBox size={14} />
          </div>
        </div>

        <CommitBar
          mode={mode}
          onModeChange={handleModeChange}
          onPrimary={() => void handlePrimary()}
          primaryLabel={
            mode === "commit" ? "CAPTURE & COMMIT" : "CAPTURE & DIFF"
          }
          busy={busy}
        />
      </section>

      <aside className="flex min-h-0 flex-col">
        <DrawerTabs
          tab={drawerTab}
          onChange={setDrawerTab}
          patchCount={patchCount}
        />

        <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {drawerTab === "patch" ? (
            diffScene ? (
              <DiffPanel
                objects={diffScene.objects}
                resolvedIds={resolved}
                onResolve={toggleResolved}
              />
            ) : (
              <p className="p-3 font-mono text-[11px] text-muted">
                NO PATCH · SHUTTER TO CAPTURE
              </p>
            )
          ) : rawDiff === null ? (
            <p className="p-3 font-mono text-[11px] text-muted">NO DIFF</p>
          ) : !rawHasChanges ? (
            <p className="p-3 font-mono text-[11px] text-muted">NO CHANGES</p>
          ) : (
            <pre
              data-testid="raw-diff"
              className="whitespace-pre-wrap p-3 font-mono text-[11px]"
              style={{ lineHeight: 1.4 }}
            >
              {rawDiff.map((line, index) => (
                <span
                  key={`${index}-${line.kind}`}
                  className={
                    line.kind === "add"
                      ? "text-added"
                      : line.kind === "remove"
                        ? "text-missing"
                        : "text-muted"
                  }
                >
                  {`${
                    line.kind === "add"
                      ? "+"
                      : line.kind === "remove"
                        ? "-"
                        : " "
                  }${line.text}\n`}
                </span>
              ))}
            </pre>
          )}
        </div>
      </aside>
    </main>
  );
}
