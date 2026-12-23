/**
 * Unit tests for services/monthly-summary.service.ts — the pure date-range,
 * idempotency and collection-rate logic behind the monthly-summary cron (#64).
 *
 * Run with: `npx tsx services/__tests__/monthly-summary.service.test.ts`
 * Each test function returns on pass, throws on failure.
 */

import {
  previousMonthRange,
  isSameUtcMonth,
  computeCollectionRate,
  allSendsSucceeded,
} from "../monthly-summary.service";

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

function runTests() {
  console.log("\nRunning monthly-summary.service tests...\n");

  // ── previousMonthRange ───────────────────────────────────────────────────

  test("previousMonthRange: Jan 1 run reports on previous December", () => {
    const now = new Date(Date.UTC(2027, 0, 1, 8, 0, 0)); // 2027-01-01 08:00 UTC
    const { start, end } = previousMonthRange(now);
    assert(start.getUTCFullYear() === 2026, "Expected start year 2026");
    assert(start.getUTCMonth() === 11, "Expected start month December (11)");
    assert(start.getUTCDate() === 1, "Expected start on the 1st");
    assert(end.getUTCFullYear() === 2026, "Expected end year 2026");
    assert(end.getUTCMonth() === 11, "Expected end month December (11)");
    assert(end.getUTCDate() === 31, "Expected end on the 31st");
  });

  test("previousMonthRange: mid-year run reports on the prior month", () => {
    const now = new Date(Date.UTC(2026, 5, 1, 8, 0, 0)); // 2026-06-01
    const { start, end } = previousMonthRange(now);
    assert(start.getUTCMonth() === 4, "Expected start month May (4)");
    assert(end.getUTCMonth() === 4, "Expected end month May (4)");
    assert(end.getUTCDate() === 31, "Expected May to end on the 31st");
  });

  test("previousMonthRange: handles a short month correctly (March -> Feb)", () => {
    const now = new Date(Date.UTC(2026, 2, 1, 8, 0, 0)); // 2026-03-01
    const { end } = previousMonthRange(now);
    assert(end.getUTCMonth() === 1, "Expected end month February (1)");
    assert(
      end.getUTCDate() === 28,
      `Expected Feb 2026 to end on the 28th, got ${end.getUTCDate()}`,
    );
  });

  // ── isSameUtcMonth ───────────────────────────────────────────────────────

  test("isSameUtcMonth: same year/month, different day -> true", () => {
    assert(
      isSameUtcMonth(
        new Date(Date.UTC(2026, 11, 1)),
        new Date(Date.UTC(2026, 11, 20)),
      ) === true,
      "Expected true for same UTC month",
    );
  });

  test("isSameUtcMonth: different months -> false", () => {
    assert(
      isSameUtcMonth(
        new Date(Date.UTC(2026, 10, 30)),
        new Date(Date.UTC(2026, 11, 1)),
      ) === false,
      "Expected false across a month boundary",
    );
  });

  test("isSameUtcMonth: same month, different year -> false", () => {
    assert(
      isSameUtcMonth(
        new Date(Date.UTC(2025, 11, 1)),
        new Date(Date.UTC(2026, 11, 1)),
      ) === false,
      "Expected false across a year boundary",
    );
  });

  // ── computeCollectionRate ────────────────────────────────────────────────

  test("computeCollectionRate: 26 of 36 paid rounds to 72%", () => {
    assert(
      computeCollectionRate(26, 36) === 72,
      `Expected 72, got ${computeCollectionRate(26, 36)}`,
    );
  });

  test("computeCollectionRate: 0 total charges -> 0, no division by zero", () => {
    assert(
      computeCollectionRate(0, 0) === 0,
      "Expected 0 for zero total charges",
    );
  });

  test("computeCollectionRate: all paid -> 100", () => {
    assert(
      computeCollectionRate(10, 10) === 100,
      "Expected 100 when everything is paid",
    );
  });

  // ── allSendsSucceeded — the "may we mark this condo as sent" gate ────────

  test("allSendsSucceeded: empty batch (no admins to email) -> true", () => {
    assert(
      allSendsSucceeded([]) === true,
      "An empty batch has nothing that could fail",
    );
  });

  test("allSendsSucceeded: every send succeeded -> true", () => {
    assert(
      allSendsSucceeded([{ success: true }, { success: true }]) === true,
      "Expected true when every send succeeded",
    );
  });

  test("allSendsSucceeded: one send failed -> false (the bug this guards against)", () => {
    assert(
      allSendsSucceeded([{ success: true }, { success: false }]) === false,
      "A single failure must prevent marking the condo as sent — otherwise " +
        "a transient outage silently skips it for the rest of the month",
    );
  });

  test("allSendsSucceeded: every send failed -> false", () => {
    assert(
      allSendsSucceeded([{ success: false }, { success: false }]) === false,
      "Expected false when every send failed",
    );
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
