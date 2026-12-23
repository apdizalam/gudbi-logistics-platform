// Fails if a dashboard source file contains a raw hex colour. Colours must come from
// @gudbi/ui-tokens (packages/ui-tokens), the only place raw values are allowed.
// Usage: node scripts/check-raw-hex.mjs [dir ...]   (default: web)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['web'];
const exts = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css']);
const skipDirs = new Set(['node_modules', '.next', 'out', 'build', 'dist', 'public']);
// #rgb, #rgba, #rrggbb, #rrggbbaa not followed by more word characters (avoids matching ids like #section-2)
const hex = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (exts.has(extname(name)) && !name.endsWith('.d.ts')) yield path;
  }
}

const hits = [];
for (const root of roots) {
  for (const file of walk(root)) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        for (const m of line.matchAll(hex)) hits.push(`${relative('.', file)}:${i + 1}  ${m[0]}`);
      });
  }
}

if (hits.length) {
  console.error(`Raw hex colours found (use @gudbi/ui-tokens instead):\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`No raw hex colours in ${roots.join(', ')}.`);
