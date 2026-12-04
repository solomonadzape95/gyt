export type SpacePreset = "desk" | "airbnb" | "workshop" | "retail";

export type ObjectStatus = "present" | "moved" | "added" | "missing";

export type SceneObject = {
  id: string;        // stable across diffs, e.g. "obj_001"
  label: string;     // human-readable, e.g. "laptop"
  zone: string;      // spatial region, e.g. "top-left"
  status: ObjectStatus;
  bbox: [number, number, number, number]; // normalized [x, y, w, h], all values 0–1
};

export type SceneJson = {
  spacePreset: SpacePreset;
  capturedAt: string; // ISO 8601
  objects: SceneObject[];
};
