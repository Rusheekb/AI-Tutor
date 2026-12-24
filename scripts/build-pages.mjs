// Builds the browser-only site for GitHub Pages into ./out.
// Usage: node scripts/build-pages.mjs   (set PAGES_BASE_PATH=/repo-name when the site is not at the domain root)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");

// SQLite for the browser is served as plain files next to the pages.
const sqlJsDist = path.dirname(require.resolve("sql.js/dist/sql-wasm.js"));
const target = path.join(root, "public", "sqljs");
fs.mkdirSync(target, { recursive: true });
for (const file of ["sql-wasm.js", "sql-wasm.wasm"]) fs.copyFileSync(path.join(sqlJsDist, file), path.join(target, file));

const next = require.resolve("next/dist/bin/next");
const result = spawnSync(process.execPath, [next, "build"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, STATIC_EXPORT: "1", NEXT_TELEMETRY_DISABLED: "1" },
});
if (result.status !== 0) process.exit(result.status ?? 1);

// GitHub Pages skips folders that start with an underscore unless this file exists.
fs.writeFileSync(path.join(root, "out", ".nojekyll"), "");
console.log("\nStatic site written to ./out");
