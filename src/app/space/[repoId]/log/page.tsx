"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import CornerBox from "@/components/CornerBox";
import DiffPanel from "@/components/DiffPanel";
import Panel from "@/components/Panel";
import { BranchIcon, DownloadIcon } from "@/components/icons";
import {
  checkoutBranch,
  getCurrentBranch,
  getHeadSha,
  listBranches,
  listCommits,
  readBufferAtCommit,
  readFileAtCommit,
  readMeta,
} from "@/lib/git";
import { shortSha } from "@/lib/format";
import { serializeScene } from "@/lib/scene";
import { exportRepoAsZip } from "@/lib/zipExport";
import type { CommitSummary, RepoMeta } from "@/types/repo";
import type { SceneJson } from "@/types/scene";

function iso(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString();
}

export default function LogPage() {
  const params = useParams<{ repoId: string | string[] }>();
  const rawRepoId = params?.repoId;
  const repoId = Array.isArray(rawRepoId) ? rawRepoId[0] : rawRepoId;

  const mountedRef = useRef(true);
  const thumbUrlsRef = useRef<string[]>([]);
  const detailTokenRef = useRef(0);

  const [repo, setRepo] = useState<RepoMeta | null>(null);
  const [commits, setCommits] = useState<CommitSummary[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [currentBranch, setCurrentBranch] = useState("main");
  const [headSha, setHeadSha] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const url of thumbUrlsRef.current) URL.revokeObjectURL(url);
      thumbUrlsRef.current = [];
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!repoId) return;
    setLoading(true);
    setError(null);

    try {
      const [meta, nextCommits, nextBranches, branch, head] = await Promise.all([
        readMeta(repoId),
        listCommits(repoId),
        listBranches(repoId),
        getCurrentBranch(repoId),
        getHeadSha(repoId),
      ]);

      if (!mountedRef.current) return;

      if (!meta) {
        setError("REPO NOT FOUND");
        return;
      }

      // Build thumbnails for commits that contain frame.webp.
      const urls: Record<string, string> = {};
      for (const commit of nextCommits) {
        if (!commit.hasFrame) continue;
        try {
          const frame = await readBufferAtCommit(repoId, commit.sha, "frame.webp");
          urls[commit.sha] = URL.createObjectURL(
            new Blob([frame], { type: "image/webp" })
          );
        } catch {
          // A missing thumbnail must not break the history view.
        }
      }

      if (!mountedRef.current) {
        for (const url of Object.values(urls)) URL.revokeObjectURL(url);
        return;
      }

      for (const url of thumbUrlsRef.current) URL.revokeObjectURL(url);
      thumbUrlsRef.current = Object.values(urls);

      setRepo(meta);
      setCommits(nextCommits);
      setBranches(nextBranches);
      setCurrentBranch(branch);
      setHeadSha(head);
      setThumbs(urls);
    } catch (err) {
      if (mountedRef.current) {
        setError(
          err instanceof Error ? err.message.toUpperCase() : "LOAD FAILED"
        );
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSelect = useCallback(
    async (commit: CommitSummary) => {
      if (!repoId) return;
      const token = detailTokenRef.current + 1;
      detailTokenRef.current = token;

      setSelectedSha(commit.sha);
      setDetail(null);
      setDetailError(null);

      try {
        const raw = await readFileAtCommit(repoId, commit.sha, "scene.json");
        if (!mountedRef.current || token !== detailTokenRef.current) return;
        const parsed = JSON.parse(raw) as SceneJson;
        // Pretty-print in the contract's deterministic key order.
        setDetail(serializeScene(parsed));
      } catch {
        if (!mountedRef.current || token !== detailTokenRef.current) return;
        setDetailError("NO scene.json AT THIS COMMIT");
      }
    },
    [repoId]
  );

  const handleBranch = useCallback(
    async (branch: string) => {
      if (!repoId || branch === currentBranch || switching) return;
      setSwitching(branch);
      setError(null);
      try {
        await checkoutBranch(repoId, branch);
        if (!mountedRef.current) return;
        // Invalidate any in-flight scene.json read from the old branch.
        detailTokenRef.current += 1;
        setSelectedSha(null);
        setDetail(null);
        setDetailError(null);
        await refresh();
      } catch (err) {
        if (mountedRef.current) {
          setError(
            err instanceof Error
              ? err.message.toUpperCase()
              : "CHECKOUT FAILED"
          );
        }
      } finally {
        if (mountedRef.current) setSwitching(null);
      }
    },
    [repoId, currentBranch, switching, refresh]
  );

  const handleExport = useCallback(async () => {
    if (!repoId) return;
    setExporting(true);
    setError(null);
    try {
      await exportRepoAsZip(
        repoId,
        repo?.displayName ?? repoId,
        shortSha(headSha, "0000000")
      );
    } catch (err) {
      if (mountedRef.current) {
        setError(
          err instanceof Error ? err.message.toUpperCase() : "EXPORT FAILED"
        );
      }
    } finally {
      if (mountedRef.current) setExporting(false);
    }
  }, [repoId, repo?.displayName, headSha]);

  if (!repoId) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-canvas">
        <p className="font-mono text-[11px] uppercase tracking-wide text-missing">
          INVALID REPO ID
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] bg-canvas" data-testid="log-page">
      <header className="flex h-7 items-center gap-2 border-b border-border px-3 font-mono text-[11px]">
        <Link
          href={`/space/${repoId}`}
          className="shrink-0 text-muted transition-colors hover:text-text"
        >
          ← HUD
        </Link>
        <span className="min-w-0 truncate font-sans text-[12px] text-text">
          {repo?.displayName ?? repoId}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-muted" title="Current branch">
          <BranchIcon size={10} />
          {currentBranch}
        </span>
        <span
          className="shrink-0 text-sha"
          title={headSha ?? "No commits"}
        >
          {shortSha(headSha)}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={exporting || !repo}
          className="flex shrink-0 items-center gap-1 border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted transition-colors hover:border-muted hover:text-text disabled:cursor-wait disabled:opacity-40"
        >
          <DownloadIcon size={10} />
          {exporting ? "PACKING…" : "EXPORT .ZIP"}
        </button>
      </header>

      <div className="mx-auto grid max-w-[1440px] gap-4 px-4 py-4 lg:grid-cols-[3fr_2fr]">
        <Panel
          title={`HISTORY (${commits.length})`}
          className="min-w-0 self-start"
          bodyClassName="p-0"
        >
          {error && (
            <p
              role="alert"
              className="border-b border-border px-3 py-2 font-mono text-[11px] uppercase tracking-wide text-missing"
            >
              {error}
            </p>
          )}

          {loading ? (
            <p className="px-3 py-4 font-mono text-[11px] uppercase tracking-wide text-muted">
              WALKING COMMITS…
            </p>
          ) : commits.length === 0 ? (
            <p className="px-3 py-4 font-mono text-[11px] uppercase tracking-wide text-muted">
              NO COMMITS YET
            </p>
          ) : (
            <ol className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute bottom-0 left-2 top-0 w-px bg-border"
              />
              {commits.map((commit) => {
                const selected = commit.sha === selectedSha;
                const isHead = commit.sha === headSha;
                return (
                  <li
                    key={commit.sha}
                    className="border-b border-border last:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelect(commit)}
                      data-testid={`commit-${commit.sha}`}
                      className={[
                        "relative flex w-full items-center gap-3 px-3 py-2 text-left transition-colors",
                        selected ? "bg-surface" : "hover:bg-surface/60",
                      ].join(" ")}
                    >
                      <span
                        aria-hidden
                        className={[
                          "absolute left-[5px] top-1/2 h-1.5 w-1.5 -translate-y-1/2",
                          selected ? "bg-text" : "bg-muted",
                        ].join(" ")}
                      />

                      <span className="relative block h-12 w-12 shrink-0 border border-border">
                        {thumbs[commit.sha] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbs[commit.sha]}
                            alt={`frame for ${shortSha(commit.sha)}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center font-mono text-[10px] text-muted">
                            NO FRAME
                          </span>
                        )}
                        <div className="pointer-events-none absolute inset-1 text-muted/40">
                          <CornerBox size={6} />
                        </div>
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="min-w-0 flex-1 truncate font-mono text-[12px] text-text"
                            title={commit.message}
                          >
                            {commit.message}
                          </span>
                          {isHead && (
                            <span className="shrink-0 border border-added px-1 font-mono text-[9px] uppercase leading-none text-added">
                              HEAD
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
                          {shortSha(commit.sha)} · {iso(commit.timestamp)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <aside className="flex min-w-0 flex-col gap-4">
          <Panel title="BRANCHES" bodyClassName="p-2">
            {branches.length === 0 ? (
              <p className="px-1 py-1 font-mono text-[11px] uppercase tracking-wide text-muted">
                NO BRANCHES
              </p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {branches.map((branch) => {
                  const active = branch === currentBranch;
                  const busy = branch === switching;
                  return (
                    <button
                      key={branch}
                      type="button"
                      onClick={() => void handleBranch(branch)}
                      disabled={busy}
                      aria-pressed={active}
                      aria-busy={busy}
                      data-testid={`branch-${branch}`}
                      className={[
                        "border px-2 py-1 font-mono text-[10px] uppercase tracking-wide transition-colors",
                        active
                          ? "border-text bg-text text-black"
                          : "border-border text-muted hover:text-text",
                        busy ? "cursor-wait opacity-40" : "",
                      ].join(" ")}
                    >
                      {branch}
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel
            title={
              selectedSha
                ? `SCENE.JSON · ${shortSha(selectedSha)}`
                : "SCENE.JSON"
            }
            bodyClassName="h-[24rem] overflow-auto"
          >
            {detail ? (
              <DiffPanel json={detail} />
            ) : (
              <p
                className={[
                  "p-3 font-mono text-[11px]",
                  detailError ? "text-missing" : "text-muted",
                ].join(" ")}
              >
                {detailError ?? "$ select a commit to inspect scene.json"}
              </p>
            )}
          </Panel>
        </aside>
      </div>
    </main>
  );
}
