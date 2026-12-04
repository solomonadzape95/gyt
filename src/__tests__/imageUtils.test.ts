import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
} from "@/lib/imageUtils";

describe("imageUtils base64 transport", () => {
  it("round-trips arbitrary bytes", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 0, maxLength: 2048 }),
        (bytes) => {
          const buffer = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength
          ) as ArrayBuffer;
          const encoded = arrayBufferToBase64(buffer);
          const decoded = new Uint8Array(base64ToArrayBuffer(encoded));
          expect(Array.from(decoded)).toEqual(Array.from(bytes));
        }
      ),
      { numRuns: 100 }
    );
  });

  it("encodes a known payload like Node's Buffer", () => {
    const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
    expect(arrayBufferToBase64(bytes.buffer)).toBe("UklGRg==");
  });
});
