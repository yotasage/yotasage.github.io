// Making the worker that searches for patterns (BL857), from the tool's worker, or from the page when the core runs there:
// a file of its own because `import.meta` cannot load in Node or in the harness's classic-script bundle (which puts its
// own in this one's place).

export function spawnSearchWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
}
