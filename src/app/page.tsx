"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CornerBox from "@/components/CornerBox";
import Panel from "@/components/Panel";
import { BranchIcon } from "@/components/icons";
import { initRepo, listRepos, readHead } from "@/lib/git";
import { DEMO_REPO_ID, seedDemoRepo } from "@/lib/demoRepo";
import { PRESETS, PRESET_KEYS } from "@/lib/presets";
import { relativeTime, shortSha } from "@/lib/format";
import type { RepoSummary } from "@/types/repo";
import type { SpacePreset } from "@/types/scene";

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "space"
  );
}

function uniqueRepoId(base: string, existing: Set<string>): string {
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export default function Dashboard() {
  const router = useRouter();
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [preset, setPreset] = useState<SpacePreset>("desk");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const runRef = useRef(0);
  const thumbsRef = useRef<Record<string, string>>({});

  const revokeThumbs = useCallback(() => {
    for (const url of Object.values(thumbsRef.current)) {
      URL.revokeObjectURL(url);
    }
    thumbsRef.current = {};
  }, []);

  const refresh = useCallback(async () => {
    const run = ++runRef.current;
    revokeThumbs();
    setThumbs({});

    try {
      const next = await listRepos();
      if (run !== runRef.current) return;

      setRepos(next);
      setLoadError(null);
      setLoading(false);

      const frames = await Promise.all(
        next
          .filter((repo) => repo.headSha)
          .map(async (repo): Promise<[string, string] | null> => {
            try {
              const head = await readHead(repo.repoId);
              if (!head) return null;
              const url = URL.createObjectURL(
                new Blob([head.frame], { type: "image/webp" })
              );
              return [repo.repoId, url];
            } catch {
              return null;
            }
          })
      );

      if (run !== runRef.current) {
        for (const frame of frames) {
          if (frame) URL.revokeObjectURL(frame[1]);
        }
        return;
      }

      const loaded: Record<string, string> = {};
      for (const frame of frames) {
        if (frame) loaded[frame[0]] = frame[1];
      }
      thumbsRef.current = loaded;
      setThumbs(loaded);
    } catch (error) {
      if (run !== runRef.current) return;
      setLoadError(
        error instanceof Error ? error.message.toUpperCase() : "LOAD FAILED"
      );
      setLoading(false);
    }
  }, [revokeThumbs]);

  useEffect(() => {
    void refresh();
    return () => {
      runRef.current += 1;
      revokeThumbs();
    };
  }, [refresh, revokeThumbs]);

  const openModal = () => {
    setCreateError(null);
    setDisplayName("");
    setPreset("desk");
    setModalOpen(true);
  };

  const handleDemo = async () => {
    if (demoLoading) return;
    setDemoLoading(true);
    setDemoError(null);
    try {
      await seedDemoRepo();
    } catch (error) {
      setDemoError(
        error instanceof Error ? error.message.toUpperCase() : "DEMO LOAD FAILED"
      );
      setDemoLoading(false);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = displayName.trim();
    if (!name || creating) return;

    setCreating(true);
    setCreateError(null);
    try {
      const repoId = uniqueRepoId(
        slugify(name),
        new Set(repos.map((repo) => repo.repoId))
      );
      await initRepo(repoId, preset, name);
      router.push(`/space/${repoId}`);
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message.toUpperCase() : "CREATE FAILED"
      );
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="h-7 border-b border-border">
        <div className="mx-auto flex h-full w-full max-w-[1440px] items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <h1 className="font-sans text-[16px] font-bold leading-none tracking-tight">
              gyt
            </h1>
            <span className="font-mono text-[11px] text-muted">
              {repos.length} {repos.length === 1 ? "repo" : "repos"}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleDemo()}
              disabled={demoLoading}
              data-testid="load-demo"
              aria-busy={demoLoading}
              className="font-mono text-[10px] text-muted transition-colors hover:text-text disabled:cursor-wait disabled:opacity-40"
            >
              LOAD DEMO — {DEMO_REPO_ID}
            </button>
            <button
              type="button"
              onClick={openModal}
              className="h-5 bg-text px-2 font-mono text-[10px] font-medium text-black transition-colors hover:bg-white disabled:opacity-40"
            >
              + NEW SPACE
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 py-4">
        {loadError && (
          <p
            role="alert"
            className="mb-2 border border-missing px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-missing"
          >
            {loadError}
          </p>
        )}

        {demoError && (
          <p
            role="alert"
            className="mb-2 border border-missing px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-missing"
          >
            {demoError}
          </p>
        )}

        {loading ? (
          <div className="border border-dashed border-border p-8 text-center font-mono text-[11px] text-muted">
            READING LIGHTNINGFS…
          </div>
        ) : repos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 border border-dashed border-border p-8 text-center">
            <p className="font-mono text-[11px] text-muted">NO SPACES</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleDemo()}
                disabled={demoLoading}
                className="border border-border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wide text-muted transition-colors hover:border-muted hover:text-text disabled:cursor-wait disabled:opacity-40"
              >
                {demoLoading ? "LOADING…" : "LOAD DEMO"}
              </button>
              <button
                type="button"
                onClick={openModal}
                className="bg-text px-3 py-1.5 font-mono text-[10px] font-medium uppercase tracking-wide text-black transition-colors hover:bg-white"
              >
                CREATE FIRST SPACE
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {repos.map((repo) => {
              const thumb = thumbs[repo.repoId];
              return (
                <Link
                  key={repo.repoId}
                  href={`/space/${repo.repoId}`}
                  className="group flex min-h-[148px] flex-col gap-3 border border-border bg-canvas p-3 transition-colors hover:bg-surface"
                >
                  <div className="relative h-16 w-full overflow-hidden border border-border bg-surface">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center font-mono text-[10px] text-muted">
                        NO FRAME
                      </span>
                    )}
                    <div className="pointer-events-none absolute inset-1.5 text-muted/40 transition-colors group-hover:text-muted">
                      <CornerBox size={8} />
                    </div>
                  </div>

                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h3 className="truncate font-sans text-[14px] font-medium tracking-tight text-text group-hover:text-white">
                      {repo.displayName}
                    </h3>
                    <span className="shrink-0 border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted">
                      {PRESETS[repo.spacePreset].label}
                    </span>
                  </div>

                  <p className="mt-auto flex min-w-0 items-center gap-1 font-mono text-[11px] text-muted">
                    <BranchIcon size={10} className="shrink-0" />
                    <span className="truncate">
                      {repo.branch} · {shortSha(repo.headSha)} ·{" "}
                      {relativeTime(repo.lastCommitTimestamp)}
                    </span>
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New space"
        >
          <Panel title="NEW SPACE" className="w-full max-w-sm">
            <form
              onSubmit={handleCreate}
              data-testid="new-space-modal"
              className="flex flex-col"
            >
              <div className="flex flex-col gap-4 p-4">
                <input
                  autoFocus
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  maxLength={48}
                  placeholder="space name"
                  aria-label="Space name"
                  className="w-full border border-border bg-canvas px-2 py-1.5 font-mono text-[12px] text-text outline-none placeholder:text-muted/60 focus:border-muted"
                />

                <fieldset className="grid grid-cols-2 gap-2">
                  <legend className="sr-only">Space preset</legend>
                  {PRESET_KEYS.map((key) => {
                    const config = PRESETS[key];
                    const active = preset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPreset(key)}
                        aria-pressed={active}
                        className={[
                          "flex flex-col items-start gap-0.5 border p-2 text-left font-mono text-[10px] uppercase tracking-wide transition-colors",
                          active
                            ? "border-text bg-text text-black"
                            : "border-border text-muted hover:border-muted hover:text-text",
                        ].join(" ")}
                      >
                        <span className="font-medium">{config.label}</span>
                        <span
                          className={
                            active ? "text-black/60" : "text-sha"
                          }
                        >
                          {config.defaultBranch}
                        </span>
                      </button>
                    );
                  })}
                </fieldset>

                {createError && (
                  <p
                    role="alert"
                    className="border border-missing px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-missing"
                  >
                    {createError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-muted transition-colors hover:text-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !displayName.trim()}
                  className="bg-text px-2 py-1 font-mono text-[10px] font-medium uppercase tracking-wide text-black transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {creating ? "INITIALIZING…" : "Create"}
                </button>
              </div>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
