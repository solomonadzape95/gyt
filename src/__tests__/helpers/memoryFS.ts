import LightningFS from "@isomorphic-git/lightning-fs";
import { __setFSForTests } from "@/lib/fs";

const MemoryBackend = (
  LightningFS as unknown as { MemoryBackend: new () => object }
).MemoryBackend;

let fsCounter = 0;
let repoCounter = 0;

/** Install a fresh in-memory LightningFS for the current test. */
export function installMemoryFS(): LightningFS {
  fsCounter += 1;
  const fs = new LightningFS(`gyt-test-${process.pid}-${fsCounter}`, {
    // The bundled .d.ts does not expose the MemoryBackend constructor.
    // @ts-expect-error -- MemoryBackend satisfies FS.IDB at runtime.
    db: new MemoryBackend(),
  });
  __setFSForTests(fs);
  return fs;
}

/** Unique repo id so tests sharing one filesystem never collide. */
export function nextRepoId(prefix = "repo"): string {
  repoCounter += 1;
  return `${prefix}-${repoCounter}`;
}
