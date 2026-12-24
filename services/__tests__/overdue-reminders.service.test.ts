/**
 * Unit tests for services/overdue-reminders.service.ts — the pure
 * grouping/idempotency/date logic behind the overdue-reminders cron (#64).
 *
 * Run with: `npx tsx services/__tests__/overdue-reminders.service.test.ts`
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from "@prisma/client";
import {
  groupOverdueChargesByOwner,
  shouldSendReminderToday,
  daysOverdue,
  type ChargeForReminderGrouping,
  type OwnerForReminder,
} from "../overdue-reminders.service";

// ---------------------------------------------------------------------------
// Test runner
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
// Fixtures
// ---------------------------------------------------------------------------

function owner(overrides: Partial<OwnerForReminder> = {}): OwnerForReminder {
  return {
    id: "owner-1",
    name: "João",
    email: "joao@example.com",
    locale: "pt",
    overdueReminderOptOut: false,
    ...overrides,
  };
}

function charge(
  overrides: Partial<ChargeForReminderGrouping> = {},
): ChargeForReminderGrouping {
  return {
    id: "charge-1",
    amount: new Prisma.Decimal("450.00"),
    paidAmount: new Prisma.Decimal("0.00"),
    dueDate: new Date("2026-11-01"),
    kind: "BUDGET",
    parentChargeId: null,
    quota: { description: "Quota Ordinária Nov 2026", penaltyEnabled: true },
    parentCharge: null,
    condominiumId: "condo-1",
    condominium: { id: "condo-1", name: "Edifício Central", address: null },
    unit: { currentOwner: owner() },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

function runTests() {
  console.log("\nRunning overdue-reminders.service tests...\n");

  // ── groupOverdueChargesByOwner ──────────────────────────────────────────

  test("groups multiple charges for the same owner into one group", () => {
    const charges = [
      charge({ id: "c1" }),
      charge({ id: "c2", dueDate: new Date("2026-10-01") }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(groups.length === 1, `Expected 1 group, got ${groups.length}`);
    assert(
      groups[0]!.charges.length === 2,
      "Expected both charges in the one group",
    );
  });

  test("groups charges for different owners separately", () => {
    const charges = [
      charge({ id: "c1" }),
      charge({
        id: "c2",
        unit: {
          currentOwner: owner({ id: "owner-2", email: "maria@example.com" }),
        },
      }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(groups.length === 2, `Expected 2 groups, got ${groups.length}`);
  });

  test("drops charges whose unit has no current owner", () => {
    const charges = [charge({ unit: { currentOwner: null } })];
    const groups = groupOverdueChargesByOwner(charges);
    assert(groups.length === 0, "Expected no groups for an ownerless unit");
  });

  test("drops charges whose owner has no email on file", () => {
    const charges = [
      charge({ unit: { currentOwner: owner({ email: null }) } }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(
      groups.length === 0,
      "Expected no groups for an owner without an email",
    );
  });

  test("respects the overdueReminderOptOut flag", () => {
    const charges = [
      charge({
        unit: { currentOwner: owner({ overdueReminderOptOut: true }) },
      }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(groups.length === 0, "Expected opted-out owner to be excluded");
  });

  test("a mix of eligible and opted-out owners only groups the eligible one", () => {
    const charges = [
      charge({ id: "c1" }),
      charge({
        id: "c2",
        unit: {
          currentOwner: owner({ id: "owner-2", overdueReminderOptOut: true }),
        },
      }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(groups.length === 1, `Expected 1 group, got ${groups.length}`);
    assert(
      groups[0]!.owner.id === "owner-1",
      "Expected the eligible owner's group",
    );
  });

  test("group carries the condominium name/address from its charges", () => {
    const charges = [
      charge({
        condominium: {
          id: "condo-1",
          name: "Edifício Central",
          address: "Rua X",
        },
      }),
    ];
    const groups = groupOverdueChargesByOwner(charges);
    assert(
      groups[0]!.condominiumName === "Edifício Central",
      "Expected condo name",
    );
    assert(groups[0]!.condominiumAddress === "Rua X", "Expected condo address");
  });

  // ── shouldSendReminderToday ──────────────────────────────────────────────

  test("shouldSendReminderToday: never reminded -> true", () => {
    const today = new Date("2026-12-19");
    assert(
      shouldSendReminderToday(null, today) === true,
      "Expected true for null",
    );
  });

  test("shouldSendReminderToday: reminded on an earlier day -> true", () => {
    const today = new Date("2026-12-19");
    const yesterday = new Date("2026-12-18T10:00:00Z");
    assert(
      shouldSendReminderToday(yesterday, today) === true,
      "Expected true: last reminder was on an earlier UTC day",
    );
  });

  test("shouldSendReminderToday: already reminded today -> false", () => {
    const today = new Date("2026-12-19");
    const laterToday = new Date("2026-12-19T15:00:00Z");
    assert(
      shouldSendReminderToday(laterToday, today) === false,
      "Expected false: already reminded today",
    );
  });

  // ── daysOverdue ────────────────────────────────────────────────────────

  test("daysOverdue: 12 days between dueDate and today", () => {
    const dueDate = new Date("2026-12-07");
    const today = new Date("2026-12-19");
    assert(
      daysOverdue(dueDate, today) === 12,
      `Expected 12, got ${daysOverdue(dueDate, today)}`,
    );
  });

  test("daysOverdue: never negative for a dueDate that is today", () => {
    const today = new Date("2026-12-19");
    assert(daysOverdue(today, today) === 0, "Expected 0 for same-day dueDate");
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
