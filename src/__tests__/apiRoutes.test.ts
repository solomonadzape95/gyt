/**
 * Direct tests for the two VLM route handlers, with the Gemini SDK mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  responseText: "",
  lastParts: null as unknown,
}));

vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return {
        generateContent: async (request: {
          contents: Array<{ parts: unknown }>;
        }) => {
          state.lastParts = request.contents[0].parts;
          return { response: { text: () => state.responseText } };
        },
      };
    }
  },
}));

import { POST as commitPOST } from "@/app/api/commit/route";
import { POST as diffPOST } from "@/app/api/diff/route";
import { PRESETS } from "@/lib/presets";
import type { SceneJson } from "@/types/scene";

const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

const SCENE: SceneJson = {
  spacePreset: "desk",
  capturedAt: "2026-01-01T00:00:00.000Z",
  objects: [
    {
      id: "obj_001",
      label: "laptop",
      zone: "center",
      status: "present",
      bbox: [0.1, 0.2, 0.3, 0.4],
    },
  ],
};

const WEBP = "UklGRg==";

function post(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function commitBody() {
  return {
    image: WEBP,
    spacePreset: "desk",
    vlmInstruction: PRESETS.desk.vlmInstruction,
  };
}

function diffBody() {
  return {
    imageA: WEBP,
    sceneA: SCENE,
    imageB: WEBP,
    spacePreset: "desk",
    vlmInstruction: PRESETS.desk.vlmInstruction,
  };
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  state.responseText = "";
  state.lastParts = null;
});

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = ORIGINAL_KEY;
});

describe("/api/commit", () => {
  it("returns 500 when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const response = await commitPOST(post("/api/commit", commitBody()));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("GEMINI_API_KEY"),
    });
  });

  it("returns 400 for a non-WebP image", async () => {
    const response = await commitPOST(
      post("/api/commit", { ...commitBody(), image: "AAAA" })
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 when the model emits an invalid SceneJson", async () => {
    state.responseText = "not json";
    const response = await commitPOST(post("/api/commit", commitBody()));
    expect(response.status).toBe(400);
  });

  it("returns a validated SceneJson with the request preset", async () => {
    state.responseText = JSON.stringify(SCENE);
    const response = await commitPOST(post("/api/commit", commitBody()));
    expect(response.status).toBe(200);

    const body = (await response.json()) as SceneJson;
    expect(body.spacePreset).toBe("desk");
    expect(body.objects).toHaveLength(1);
    expect(Number.isNaN(Date.parse(body.capturedAt))).toBe(false);
  });
});

describe("/api/diff", () => {
  it("sends only Image B when there is no HEAD", async () => {
    state.responseText = JSON.stringify(SCENE);
    const response = await diffPOST(
      post("/api/diff", {
        imageA: null,
        sceneA: null,
        imageB: WEBP,
        spacePreset: "desk",
        vlmInstruction: PRESETS.desk.vlmInstruction,
      })
    );

    expect(response.status).toBe(200);
    const parts = state.lastParts as Array<{
      inlineData?: { data: string };
      text?: string;
    }>;
    expect(parts).toHaveLength(2);
    expect(parts[0].inlineData?.data).toBe(WEBP);
    expect(parts[1].text).toContain("first snapshot");

    const body = (await response.json()) as SceneJson;
    expect(body.objects.every((o) => o.status === "present")).toBe(true);
  });

  it("preserves HEAD ids omitted by the model", async () => {
    const head: SceneJson = {
      ...SCENE,
      objects: [
        SCENE.objects[0],
        {
          id: "obj_002",
          label: "mug",
          zone: "kitchen",
          status: "present",
          bbox: [0.4, 0.35, 0.06, 0.05],
        },
      ],
    };

    state.responseText = JSON.stringify({
      ...SCENE,
      objects: [{ ...SCENE.objects[0], status: "moved" }],
    });

    const response = await diffPOST(
      post("/api/diff", { ...diffBody(), sceneA: head })
    );
    expect(response.status).toBe(200);

    const body = (await response.json()) as SceneJson;
    const ids = body.objects.map((o) => o.id).sort();
    expect(ids).toEqual(["obj_001", "obj_002"]);
    expect(body.objects.find((o) => o.id === "obj_002")?.status).toBe(
      "missing"
    );

    const parts = state.lastParts as Array<{ inlineData?: unknown; text?: string }>;
    expect(parts).toHaveLength(4);
    expect(parts[1].text).toContain("obj_002");
  });

  it("rejects a mismatched imageA/sceneA pair", async () => {
    const response = await diffPOST(
      post("/api/diff", { ...diffBody(), sceneA: null })
    );
    expect(response.status).toBe(400);
  });

  it("returns 500 when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const response = await diffPOST(post("/api/diff", diffBody()));
    expect(response.status).toBe(500);
  });
});
