#!/usr/bin/env node
import { basename } from "node:path";
import { inspectGlbFile } from "../lib/glb-inspector.mjs";
import { checkStores } from "../lib/store-rules.mjs";

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const strictMode = args.includes("--strict");
const storeFlagIdx = args.indexOf("--store");
const storeFilter = storeFlagIdx !== -1 ? args[storeFlagIdx + 1]?.toLowerCase() : null;
const files = args.filter((a, i) => !a.startsWith("--") && (storeFlagIdx === -1 || i !== storeFlagIdx + 1));

if (files.length === 0) {
  console.error("Usage: validate-store-glb <model.glb> [more.glb...] [--store shopify|google|amazon] [--strict] [--json]");
  process.exit(2);
}

let exitCode = 0;
const results = [];

for (const file of files) {
  const info = inspectGlbFile(file);
  let checks = checkStores(info);
  if (storeFilter) checks = checks.filter((c) => c.id === storeFilter);

  for (const c of checks) {
    if (c.verdict === "OVER" || (strictMode && c.verdict === "FIX")) exitCode = 1;
  }

  results.push({ file: basename(file), info, checks });

  if (!jsonMode) {
    console.log(`\n=== ${basename(file)} (${(info.bytes / (1024 * 1024)).toFixed(2)} MB, ${info.triangles.toLocaleString("en-US")} tris, ${info.images.length} textures) ===`);
    if (info.sizeMeters) {
      console.log(`Dimensions (m): ${info.sizeMeters.join(" x ")}`);
    }
    for (const c of checks) {
      console.log(`  [${c.verdict}] ${c.store}`);
      for (const r of c.rows) {
        console.log(`    - ${r.label} (${r.status}): ${r.detail}`);
      }
    }
  }
}

if (jsonMode) {
  console.log(JSON.stringify(results, null, 2));
}

process.exit(exitCode);
