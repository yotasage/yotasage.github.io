/**
 * The HDF5 runtime for Node (unit tests and the plotter harness only; the site never imports this file): h5wasm's
 * Node build, which opens real paths, so a source's bytes are written to a temporary file first.
 * Use: `setH5Runtime(nodeH5Runtime)` (../h5runtime.ts).
 */

import type { H5Api, H5Runtime } from './h5runtime';

export async function nodeH5Runtime(): Promise<H5Runtime> {
  const mod = (await import('h5wasm/node')) as unknown as H5Api & { ready: Promise<unknown> };
  await mod.ready;
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  return {
    api: mod,
    async open(source) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'h5node-'));
      const file = path.join(dir, 'file.h5');
      const bytes = await source.read(0, source.size);
      fs.writeFileSync(file, bytes);
      return { path: file, copied: bytes.length, release: () => fs.rmSync(dir, { recursive: true, force: true }) };
    },
  };
}
