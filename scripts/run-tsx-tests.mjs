// Runs the standalone tsx test scripts (*.test.ts outside lib/) one at a time.
// Each script prints its own results and exits non-zero on failure.
// Jest owns *.test.tsx and lib/**/*.test.ts (see jest.config.mjs).
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const root = process.cwd();
const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "e2e", "lib"]);

function findTests(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) found.push(...findTests(path));
    } else if (entry.name.endsWith(".test.ts")) {
      found.push(path);
    }
  }
  return found;
}

const files = findTests(root).sort();
const failed = [];

for (const file of files) {
  const name = relative(root, file).split(sep).join("/");
  console.log(`\n▶ ${name}`);
  const result = spawnSync(process.execPath, [tsxCli, file], {
    stdio: "inherit",
  });
  if (result.status !== 0) failed.push(name);
}

console.log(
  `\n${files.length - failed.length}/${files.length} test files passed`,
);
if (failed.length > 0) {
  console.log(`Failed:\n${failed.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
