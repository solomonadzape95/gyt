import { commitSnapshot, initRepo, removeRepo } from "./git";
import { getFS } from "./fs";
import { validateSceneJson } from "./validateScene";
import type { SceneJson } from "@/types/scene";

export const DEMO_REPO_ID = "airbnb-unit-4b";
export const DEMO_DISPLAY_NAME = "Airbnb Unit 4B";

export type DemoSnapshot = {
  scene: SceneJson;
  frame: ArrayBuffer;
};

export type DemoAssets = {
  baseline: DemoSnapshot;
  changed: DemoSnapshot;
};

const SCENE_URLS = {
  baseline: "/demo/scene-baseline.json",
  changed: "/demo/scene-changed.json",
} as const;

const FRAME_URLS = {
  baseline: "/demo/frame-baseline.webp",
  changed: "/demo/frame-changed.webp",
} as const;

async function loadScene(
  url: string,
  fetchImpl: typeof fetch
): Promise<SceneJson> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url} (${response.status})`);
  }

  const result = validateSceneJson(await response.json());
  if (!result.ok) {
    throw new Error(`${url}: ${result.error}`);
  }

  return { ...result.value, spacePreset: "airbnb" };
}

async function loadFrame(
  url: string,
  fetchImpl: typeof fetch
): Promise<ArrayBuffer> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url} (${response.status})`);
  }
  return response.arrayBuffer();
}

/**
 * Fetch the bundled demo scenes and frames.
 */
export async function loadDemoAssets(
  fetchImpl: typeof fetch = fetch
): Promise<DemoAssets> {
  const [baselineScene, changedScene, baselineFrame, changedFrame] =
    await Promise.all([
      loadScene(SCENE_URLS.baseline, fetchImpl),
      loadScene(SCENE_URLS.changed, fetchImpl),
      loadFrame(FRAME_URLS.baseline, fetchImpl),
      loadFrame(FRAME_URLS.changed, fetchImpl),
    ]);

  if (!changedScene.objects.some((o) => o.status === "moved")) {
    throw new Error("Demo assets must contain a moved object");
  }
  if (!changedScene.objects.some((o) => o.status === "missing")) {
    throw new Error("Demo assets must contain a missing object");
  }

  return {
    baseline: { scene: baselineScene, frame: baselineFrame },
    changed: { scene: changedScene, frame: changedFrame },
  };
}

/**
 * Reset /repos/airbnb-unit-4b and create exactly two snapshot commits.
 * The initial commit is skipped so the log has exactly two entries (P2.1).
 */
export async function seedDemoRepoFromData(assets: DemoAssets): Promise<void> {
  await removeRepo(DEMO_REPO_ID);
  await initRepo(DEMO_REPO_ID, "airbnb", DEMO_DISPLAY_NAME, {
    initialCommit: false,
  });
  await commitSnapshot(
    DEMO_REPO_ID,
    assets.baseline.scene,
    assets.baseline.frame
  );
  await commitSnapshot(
    DEMO_REPO_ID,
    assets.changed.scene,
    assets.changed.frame
  );
}

/**
 * One-click demo loader: reset the demo repo, seed two commits, then navigate
 * to its HUD. Re-running always leaves exactly two commits (P2.3).
 */
export async function seedDemoRepo(options?: {
  fetchImpl?: typeof fetch;
  navigate?: boolean;
}): Promise<void> {
  const assets = await loadDemoAssets(options?.fetchImpl ?? fetch);
  await seedDemoRepoFromData(assets);

  // LightningFS persists its superblock on a debounce. Flush before a hard
  // navigation so the newly seeded repo is present on the next page load.
  await getFS().promises.flush();

  if (
    options?.navigate !== false &&
    typeof window !== "undefined" &&
    window.location
  ) {
    window.location.assign(`/space/${DEMO_REPO_ID}`);
  }
}
