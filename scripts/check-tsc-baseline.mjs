// Fails if `tsc --noEmit` reports more errors than the recorded baseline.
// The codebase isn't type-clean yet; this stops it getting worse. When a PR
// fixes errors, lower the number in .github/tsc-error-baseline in that PR.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const baseline = Number(
  readFileSync(".github/tsc-error-baseline", "utf8").trim(),
);
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const { stdout } = spawnSync(
  process.execPath,
  [tsc, "--noEmit", "--pretty", "false"],
  {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  },
);
const errors = stdout.split("\n").filter((line) => /error TS\d+/.test(line));

console.log(`tsc errors: ${errors.length} (baseline ${baseline})`);
if (errors.length > baseline) {
  console.log(errors.join("\n"));
  console.log(
    `\n${errors.length - baseline} new type error(s) — fix them before merging.`,
  );
  process.exit(1);
}
if (errors.length < baseline) {
  console.log(
    `Fewer errors than the baseline — lower .github/tsc-error-baseline to ${errors.length}.`,
  );
}
