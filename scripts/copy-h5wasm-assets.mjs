// Copies h5wasm (NIST; the HDF5 C library 2.0.0 compiled to WebAssembly) into public/h5wasm, unmodified, so the plotter
// and the FFT tool can load it by URL when an HDF5 or MATLAB v7.3 file is opened (lib/waveforms/h5runtime.ts), as a
// static site without a CDN. Runs on `npm install` / `npm ci`.
//
// - hdf5_hl.js: the ES-module loader; hdf5_util.js: the Emscripten module with the WebAssembly inlined;
//   file_handlers.js: helpers the package ships beside them. LICENSE.txt: NIST's notice and the HDF5 licence.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'node_modules', 'h5wasm');
const dest = join(root, 'public', 'h5wasm');
const FILES = [['dist/esm/hdf5_hl.js', 'hdf5_hl.js'], ['dist/esm/hdf5_util.js', 'hdf5_util.js'], ['dist/esm/file_handlers.js', 'file_handlers.js'], ['LICENSE.txt', 'LICENSE.txt']];

rmSync(dest, { recursive: true, force: true });
if (!existsSync(join(pkg, 'package.json'))) {
  console.warn('h5wasm is not installed; skipping the copy of the HDF5 library.');
} else {
  mkdirSync(dest, { recursive: true });
  for (const [from, to] of FILES) cpSync(join(pkg, from), join(dest, to));
  console.log('Copied the HDF5 library (h5wasm) to public/h5wasm.');
}
