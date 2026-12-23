/**
 * Unit tests for services/charge-penalty.service.ts — the shared
 * `penaltyEnabled` rule used by both the daily-financial-sweep cron (#172)
 * and the overdue-reminders cron (#64, "Update (2026-12-18)").
 *
 * Uses a hand-rolled in-memory mock of `prisma.charge.findUnique`, the only
 * call the function makes, so this runs without a real database.
 * Run with: `npx tsx services/__tests__/charge-penalty.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { isPenaltyEnabledForCharge } from "../charge-penalty.service";
import type { ChargeForPenaltyCheck } from "../charge-penalty.service";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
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
// Minimal Prisma mock — only prisma.charge.findUnique is ever called
// ---------------------------------------------------------------------------

type MockParentCharge = {
  id: string;
  quota: { penaltyEnabled: boolean } | null;
};

function buildPrismaMock(parents: MockParentCharge[]) {
  return {
    charge: {
      findUnique: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        return parents.find((p) => p.id === w["id"]) ?? null;
      },
    },
  } as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning charge-penalty.service tests...\n");

  await test("BUDGET charge with penaltyEnabled=true on its quota", async () => {
    const prisma = buildPrismaMock([]);
    const charge: ChargeForPenaltyCheck = {
      kind: "BUDGET",
      parentChargeId: null,
      quota: { penaltyEnabled: true },
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === true,
      "Expected true for BUDGET charge with penaltyEnabled quota",
    );
  });

  await test("BUDGET charge with penaltyEnabled=false on its quota", async () => {
    const prisma = buildPrismaMock([]);
    const charge: ChargeForPenaltyCheck = {
      kind: "BUDGET",
      parentChargeId: null,
      quota: { penaltyEnabled: false },
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === false,
      "Expected false for BUDGET charge with penaltyEnabled=false quota",
    );
  });

  await test("PENALTY charge (no quota, not ADJUSTMENT) is never itself penaltyEnabled", async () => {
    const prisma = buildPrismaMock([]);
    const charge: ChargeForPenaltyCheck = {
      kind: "PENALTY",
      parentChargeId: "budget-1",
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === false,
      "A PENALTY charge should never report penaltyEnabled=true for itself",
    );
  });

  await test("quota-less ADJUSTMENT walks parentChargeId to the parent's quota (enabled)", async () => {
    const prisma = buildPrismaMock([
      { id: "budget-1", quota: { penaltyEnabled: true } },
    ]);
    const charge: ChargeForPenaltyCheck = {
      kind: "ADJUSTMENT",
      parentChargeId: "budget-1",
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === true,
      "Expected true: parent's quota has penaltyEnabled=true",
    );
  });

  await test("quota-less ADJUSTMENT walks parentChargeId to the parent's quota (disabled)", async () => {
    const prisma = buildPrismaMock([
      { id: "budget-1", quota: { penaltyEnabled: false } },
    ]);
    const charge: ChargeForPenaltyCheck = {
      kind: "ADJUSTMENT",
      parentChargeId: "budget-1",
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === false,
      "Expected false: parent's quota has penaltyEnabled=false",
    );
  });

  await test("quota-less ADJUSTMENT whose parent has no quota defaults to true (rare edge case)", async () => {
    const prisma = buildPrismaMock([{ id: "penalty-1", quota: null }]);
    const charge: ChargeForPenaltyCheck = {
      kind: "ADJUSTMENT",
      parentChargeId: "penalty-1",
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === true,
      "Expected true fallback when the parent charge has no quota",
    );
  });

  await test("quota-less ADJUSTMENT whose parentChargeId points to a non-existent charge defaults to true", async () => {
    // Distinct from the "parent found but quota is null" case above:
    // findUnique returns null outright (a dangling parentChargeId — the
    // parent row doesn't exist), exercising parent?.quota?.penaltyEnabled's
    // optional-chaining short-circuit on a null `parent` itself, not just
    // a null `parent.quota`.
    const prisma = buildPrismaMock([]);
    const charge: ChargeForPenaltyCheck = {
      kind: "ADJUSTMENT",
      parentChargeId: "does-not-exist",
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === true,
      "Expected true fallback when the parent charge doesn't exist at all",
    );
  });

  await test("quota-less ADJUSTMENT with no parentChargeId at all defaults to true (rare edge case)", async () => {
    const prisma = buildPrismaMock([]);
    const charge: ChargeForPenaltyCheck = {
      kind: "ADJUSTMENT",
      parentChargeId: null,
      quota: null,
    };
    assert(
      (await isPenaltyEnabledForCharge(prisma, charge)) === true,
      "Expected true fallback when there is no parent charge to walk to",
    );
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
