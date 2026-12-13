/**
 * Unit tests for scripts/check-pr-body.ts (issue #287).
 *
 * The script under test is plain Node ESM (`.mjs`, no TypeScript, no
 * dependencies) because it runs standalone inside a GitHub Actions step with
 * no `npm ci`/tsx available beyond what actions/setup-node provides. We still
 * get type-checked, fast, offline tests for free by writing the spec as a
 * `.ts` file that imports the `.mjs` directly and running it with the
 * existing tsx runner (`npm run test:unit`, which already walks every
 * `*.test.ts` outside `lib/` — `scripts/` included) instead of adding a
 * second test tool just for this one file.
 *
 * Run with: `npx tsx scripts/__tests__/check-pr-body.test.ts`
 */

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  check,
  closingIssues,
  howToTestSectionError,
  isExempt,
} from "../check-pr-body.mjs";

const SCRIPT = fileURLToPath(new URL("../check-pr-body.mjs", import.meta.url));

const HOW_TO_TEST_OK = "## How to test\nRan `npm test` and `npm run lint`.\n";
const HOW_TO_TEST_PLACEHOLDER_COMMENT =
  "## How to test\n<!-- describe how you verified this change -->\n";

// ---------------------------------------------------------------------------
// Test runner (same hand-rolled pattern as services/__tests__/*.test.ts)
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

console.log("\nRunning check-pr-body tests...\n");

// ── "## How to test" section ────────────────────────────────────────────────

test("check: passes with content under How to test and a matching issue", () => {
  const body = "Closes #5\n\n" + HOW_TO_TEST_OK;
  assert(check(body, { branch: "mid/5-x" }).length === 0, "expected no errors");
});

test("howToTestSectionError: missing section fails", () => {
  const err = howToTestSectionError("Closes #5\n## What changed\nx\n");
  assert(err !== null, "expected an error");
  assert(err!.includes("missing"), `expected 'missing', got: ${err}`);
});

test("howToTestSectionError: empty section (no content before next heading) fails", () => {
  const body = "## How to test\n\n## Trade-offs / uncertainties\nnone\n";
  const err = howToTestSectionError(body);
  assert(err !== null, "expected an error");
  assert(err!.includes("empty"), `expected 'empty', got: ${err}`);
});

test("howToTestSectionError: untouched HTML-comment placeholder fails", () => {
  const err = howToTestSectionError(HOW_TO_TEST_PLACEHOLDER_COMMENT);
  assert(err !== null, "expected an error");
  assert(err!.includes("empty"), `expected 'empty', got: ${err}`);
});

test("howToTestSectionError: section ends at the next heading", () => {
  const body = "## How to test\n\n## Checklist\n- [x] done\n";
  const err = howToTestSectionError(body);
  assert(err !== null && err.includes("empty"), "expected empty-section error");
});

test("check: empty body fails", () => {
  assert(check("").length > 0, "expected an error for empty body");
  assert(
    check("   \n").length > 0,
    "expected an error for whitespace-only body",
  );
});

// ── Closing-keyword / issue-number matching ────────────────────────────────

test("closingIssues: extracts a single issue number", () => {
  assert(
    JSON.stringify(closingIssues("Closes #5\n")) === JSON.stringify(["5"]),
    "expected ['5']",
  );
});

test("closingIssues: extracts a comma-separated list", () => {
  assert(
    JSON.stringify(closingIssues("Closes #1, #2\n")) ===
      JSON.stringify(["1", "2"]),
    "expected ['1', '2']",
  );
});

test("closingIssues: ignores inline code spans", () => {
  const body = "`Closes #99`\n" + HOW_TO_TEST_OK;
  assert(
    JSON.stringify(closingIssues(body)) === JSON.stringify([]),
    "expected no issues extracted from a code span",
  );
});

test("closingIssues: ignores fenced code blocks", () => {
  const body = "Example:\n```\nFixes #945\n```\n";
  assert(
    JSON.stringify(closingIssues(body)) === JSON.stringify([]),
    "expected no issues extracted from a fenced block",
  );
});

test("closingIssues: 'Part of'/'Refs' are not closing keywords", () => {
  const body = "Part of #944\nRefs #12\n" + HOW_TO_TEST_OK;
  assert(
    JSON.stringify(closingIssues(body)) === JSON.stringify([]),
    "expected 'Part of'/'Refs' to be exempt",
  );
});

test("check: closing keyword in prose counts, but a code span does not", () => {
  const base = "Closes #5\n" + HOW_TO_TEST_OK;
  const prose = base + "Example: a body saying Closes #944 here.\n";
  const errs = check(prose, { branch: "mid/5-x" });
  assert(
    errs.length === 1 && (errs[0] ?? "").includes("#944"),
    `expected one error mentioning #944, got: ${JSON.stringify(errs)}`,
  );

  const fenced = base + "Example: `Closes #944` and\n```\nFixes #945\n```\n";
  assert(
    check(fenced, { branch: "mid/5-x" }).length === 0,
    "expected code span / fenced examples to be ignored",
  );
});

test("check: mismatch names the offending issue number", () => {
  const body = "Closes #944\n" + HOW_TO_TEST_OK;
  const errs = check(body, { branch: "mid/913-foo", title: "fix(#913): foo" });
  assert(
    errs.length === 1 && (errs[0] ?? "").includes("#944"),
    `expected one error mentioning #944, got: ${JSON.stringify(errs)}`,
  );
});

test("check: matches via branch, title, or commit message", () => {
  const body = "Fixes #7\n" + HOW_TO_TEST_OK;
  assert(
    check(body, { branch: "mid/7-x" }).length === 0,
    "expected branch match",
  );
  assert(
    check(body, { branch: "zzz", title: "fix(#7): a" }).length === 0,
    "expected title match",
  );
  assert(
    check(body, { branch: "zzz", title: "a", commits: "wip\n\nrefs #7" })
      .length === 0,
    "expected commit match",
  );
});

test("check: issue number is not substring-matched", () => {
  const body = "Closes #94\n" + HOW_TO_TEST_OK;
  const errs = check(body, { branch: "mid/944-x" });
  assert(
    errs.length === 1 && (errs[0] ?? "").includes("#94"),
    `expected #94 to NOT match within #944, got: ${JSON.stringify(errs)}`,
  );
});

test("check: multiple closing numbers are each checked independently", () => {
  const body = "Closes #1, #2\n" + HOW_TO_TEST_OK;
  const errs = check(body, { branch: "mid/1-x" });
  assert(
    errs.length === 1 && (errs[0] ?? "").includes("#2"),
    `expected one error mentioning #2, got: ${JSON.stringify(errs)}`,
  );
});

// ── Exemptions ───────────────────────────────────────────────────────────

test("isExempt: bot authors are exempt", () => {
  assert(isExempt("dependabot[bot]"), "expected dependabot[bot] to be exempt");
  assert(!isExempt("a-human"), "expected a human author to not be exempt");
});

test("check: bot author bypasses all rules", () => {
  assert(
    check("", { author: "dependabot[bot]" }).length === 0,
    "expected bot author to bypass the empty-body rule too",
  );
});

// ── CLI exit codes ─────────────────────────────────────────────────────────

test("CLI: exits 0 on a passing body, 1 on a failing body, 2 on missing input", () => {
  const dir = mkdtempSync(join(tmpdir(), "check-pr-body-"));
  const goodFile = join(dir, "good.md");
  const badFile = join(dir, "bad.md");
  writeFileSync(goodFile, "Closes #5\n" + HOW_TO_TEST_OK);
  writeFileSync(badFile, "Closes #5\n");

  const base = [SCRIPT, "--branch", "mid/5-x"];
  const ok = spawnSync(process.execPath, [...base, "--body-file", goodFile], {
    encoding: "utf8",
  });
  const bad = spawnSync(process.execPath, [...base, "--body-file", badFile], {
    encoding: "utf8",
  });
  const missing = spawnSync(
    process.execPath,
    [...base, "--body-file", join(dir, "does-not-exist.md")],
    { encoding: "utf8" },
  );

  assert(ok.status === 0, `expected exit 0, got ${ok.status}: ${ok.stdout}`);
  assert(
    bad.status === 1 && bad.stdout.includes("How to test"),
    `expected exit 1 mentioning 'How to test', got ${bad.status}: ${bad.stdout}`,
  );
  assert(
    missing.status === 2,
    `expected exit 2 for a missing file, got ${missing.status}`,
  );
});

// ── Summary ──────────────────────────────────────────────────────────────

console.log(`\n${"─".repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
