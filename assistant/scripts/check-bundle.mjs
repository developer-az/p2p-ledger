// Bundle size budget check. Reads the JS chunks emitted by `vite build` and
// fails when the largest chunk or the whole JS payload exceeds its raw budget.
// No dependencies on purpose: works with plain node, no install step.

import { readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const MAX_CHUNK_BYTES = 300 * 1024;
// Raised from 700 to 780 kB for the visx quant charts: the shared Charts chunk (visx scale, shape
// and curve over a prebundled d3) is ~45 kB raw and the Insights/Forecast views grew ~17 kB. It loads
// only with those two lazy routes. Measured total after the change: 750.8 kB. Largest chunk budget is unchanged.
// Raised again from 780 to 820 kB for phase 6: the OGL liquid-metal backdrop is its own lazy chunk
// (hero-backdrop-gl, 47.9 kB raw; ogl's Renderer/Program/Mesh pull in their math and state classes) and
// the landing page, now lazy as Welcome, carries Figure3D and the chart primitives. The landing route
// loads index + Welcome + Charts; the OGL chunk only fetches after idle and only if WebGL exists.
// Measured total after the change: 819.5 kB (was 751.0 kB). The largest-chunk budget is unchanged.
// Raised a last time from 820 to 850 kB at the end of the Ink & Bullion redesign (3D figures, WebGL
// backdrop and visx charts together) so the next small feature has real headroom (about 30 kB). All
// of it is lazy route code except the shell; the largest-chunk budget (300 kB) is unchanged.
// Raised from 850 to 980 kB for Round 3 (new transaction experience): measured total was 907.6 kB, i.e.
// +60 kB over the 847.4 kB before it. That is the lazy merchant chunk (catalogue, search, 22 brand marks
// and the logo tile, 42.5 kB raw), the new AddSheet chunk (17.6 kB), and the celebration scene (money bird,
// coins) plus new CSS. The shell stays small: index went down from 273.8 to 268.7 kB because AddSheet and
// the catalogue load on demand. The largest-chunk budget (300 kB) is unchanged.
const MAX_TOTAL_BYTES = 980 * 1024;
const ASSETS_DIR = path.resolve(fileURLToPath(new URL('../dist/assets', import.meta.url)));

const kB = (bytes) => (bytes / 1024).toFixed(1);

let names;
try {
  names = await readdir(ASSETS_DIR);
} catch {
  console.error(`BLOCKED: no build output at ${ASSETS_DIR}`);
  console.error('Run `npx vite build` in assistant/ before `npm run check:bundle`.');
  process.exit(1);
}

const jsFiles = names.filter((name) => name.endsWith('.js')).sort();
if (jsFiles.length === 0) {
  console.error(`BLOCKED: no .js files in ${ASSETS_DIR}`);
  console.error('Run `npx vite build` in assistant/ before `npm run check:bundle`.');
  process.exit(1);
}

const rows = [];
for (const name of jsFiles) {
  const { size } = await stat(path.join(ASSETS_DIR, name));
  rows.push({ name, size });
}
rows.sort((a, b) => b.size - a.size);

const total = rows.reduce((sum, row) => sum + row.size, 0);
const largest = rows[0];

const nameWidth = Math.max('file'.length, ...rows.map((row) => row.name.length));
console.log(`${'file'.padEnd(nameWidth)}  kB`);
console.log(`${'-'.repeat(nameWidth)}  ${'-'.repeat(8)}`);
for (const row of rows) {
  console.log(`${row.name.padEnd(nameWidth)}  ${kB(row.size).padStart(8)}`);
}
console.log(`${'-'.repeat(nameWidth)}  ${'-'.repeat(8)}`);
console.log(`${'total'.padEnd(nameWidth)}  ${kB(total).padStart(8)}`);

const failures = [];
if (largest.size > MAX_CHUNK_BYTES) {
  failures.push(
    `largest chunk ${largest.name} is ${kB(largest.size)} kB, budget ${kB(MAX_CHUNK_BYTES)} kB`,
  );
}
if (total > MAX_TOTAL_BYTES) {
  failures.push(`total JS is ${kB(total)} kB, budget ${kB(MAX_TOTAL_BYTES)} kB`);
}

if (failures.length) {
  for (const failure of failures) console.error(`BLOCKED: ${failure}`);
  process.exit(1);
}

console.log(
  `PASS: largest ${kB(largest.size)} kB / ${kB(MAX_CHUNK_BYTES)} kB, total ${kB(total)} kB / ${kB(MAX_TOTAL_BYTES)} kB.`,
);
