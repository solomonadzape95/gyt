// @vitest-environment jsdom
/**
 * P4.4 — "$ working tree clean" appears iff every changed object is resolved.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DiffPanel from "@/components/DiffPanel";
import { isWorkingTreeClean } from "@/lib/diff";
import { objectsArb } from "./helpers/arbitraries";
import type { SceneObject } from "@/types/scene";

function object(
  id: string,
  status: SceneObject["status"],
  label = "thing"
): SceneObject {
  return {
    id,
    label,
    zone: "center",
    status,
    bbox: [0.1, 0.2, 0.3, 0.4],
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("P4.4 Resolved Convergence", () => {
  it("shows the clean message iff every changed object is resolved", () => {
    /**
     * Validates: Requirements P4.4
     */
    fc.assert(
      fc.property(
        objectsArb,
        fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }),
        (objects, flags) => {
          const changed = objects.filter((o) => o.status !== "present");
          const resolved = new Set(
            changed
              .filter((_object, index) => flags[index])
              .map((o) => o.id)
          );
          const allResolved = changed.every((o) => resolved.has(o.id));

          // The pure predicate and the UI must agree.
          expect(isWorkingTreeClean(objects, resolved)).toBe(allResolved);

          const { queryByTestId } = render(
            <DiffPanel
              objects={objects}
              resolvedIds={resolved}
              onResolve={() => {}}
            />
          );
          const cleanMarker = queryByTestId("working-tree-clean");
          expect(cleanMarker !== null).toBe(allResolved);

          cleanup();
        }
      ),
      { numRuns: 50 }
    );
  });

  it("renders changed objects as semantic diff lines", () => {
    render(
      <DiffPanel
        objects={[
          object("obj_001", "present", "laptop"),
          object("obj_002", "moved", "chair"),
          object("obj_003", "added", "plant"),
          object("obj_004", "missing", "lamp"),
        ]}
        resolvedIds={new Set()}
        onResolve={() => {}}
      />
    );

    expect(screen.queryByTestId("diff-line-obj_001")).toBeNull();
    expect(screen.getByTestId("diff-line-obj_002").textContent).toBe(
      "~ obj_002 chair @ center  bbox:[0.1,0.2,0.3,0.4]"
    );
    expect(screen.getByTestId("diff-line-obj_003").textContent).toBe(
      "+ obj_003 plant @ center  bbox:[0.1,0.2,0.3,0.4]"
    );
    expect(screen.getByTestId("diff-line-obj_004").textContent).toBe(
      "- obj_004 lamp @ center  bbox:[0.1,0.2,0.3,0.4]"
    );
  });

  it("calls onResolve on click and dims resolved lines to 0.4", () => {
    const onResolve = vi.fn();
    const objects = [object("obj_001", "moved")];

    const { rerender } = render(
      <DiffPanel
        objects={objects}
        resolvedIds={new Set()}
        onResolve={onResolve}
      />
    );

    const line = screen.getByTestId("diff-line-obj_001");
    expect(line.style.opacity).toBe("1");
    expect(line.className).toContain("w-full");
    expect(line.className).toContain("text-left");
    expect(line.className).toContain("text-moved");
    expect(line.className).toContain("hover:bg-surface");
    fireEvent.click(line);
    expect(onResolve).toHaveBeenCalledWith("obj_001");

    rerender(
      <DiffPanel
        objects={objects}
        resolvedIds={new Set(["obj_001"])}
        onResolve={onResolve}
      />
    );
    expect(screen.getByTestId("diff-line-obj_001").style.opacity).toBe("0.4");
    expect(screen.getByTestId("working-tree-clean")).toBeTruthy();
  });

  it("shows the clean state for a diff with no changes", () => {
    render(
      <DiffPanel
        objects={[object("obj_001", "present")]}
        resolvedIds={new Set()}
        onResolve={() => {}}
      />
    );
    expect(screen.getByTestId("working-tree-clean")).toBeTruthy();
  });

  it("renders pretty-printed JSON in read-only mode without diff chrome", () => {
    const json = '{\n  "spacePreset": "desk",\n  "objects": []\n}';

    render(<DiffPanel json={json} />);

    expect(screen.getByTestId("diff-json").textContent).toBe(json);
    expect(screen.queryByTestId("diff-lines")).toBeNull();
    expect(screen.queryByTestId("working-tree-clean")).toBeNull();
    expect(screen.queryByText(/git (diff|show)/i)).toBeNull();
  });
});
