/**
 * Unit tests for the daily-financial-sweep cron logic.
 *
 * Since the route handler uses the global `prisma` instance from @/lib/prisma
 * (making it impractical to mock), these tests verify the business logic
 * formulas and rules as pure unit tests — independent of the route handler.
 *
 * Formulas tested:
 *   - OVERDUE sweep WHERE clause: dueDate < today AND status IN [PENDING, PARTIAL] AND kind != PENALTY
 *   - Penalty math: PERCENTAGE = outstanding * pct / 100 (2dp), FLAT = fixed value
 *   - Idempotency rule: skip charge if it already has a PENALTY child
 *   - Grace period: dueDate + gracePeriodDays < today → trigger penalty
 *
 * Run with: `npx tsx services/__tests__/daily-financial-sweep.test.ts`
 */

import { Prisma } from '@prisma/client';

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
// Pure helper: penalty amount computation
// (mirrors the logic in app/api/cron/daily-financial-sweep/route.ts)
// ---------------------------------------------------------------------------

function computePenaltyAmount(
  outstanding: Prisma.Decimal,
  penaltyType: 'PERCENTAGE' | 'FLAT',
  penaltyValue: Prisma.Decimal,
): Prisma.Decimal {
  if (penaltyType === 'PERCENTAGE') {
    return outstanding.mul(penaltyValue).div(100).toDecimalPlaces(2);
  }
  // FLAT
  return new Prisma.Decimal(penaltyValue);
}

// ---------------------------------------------------------------------------
// Pure helper: overdue sweep filter
// (mirrors WHERE clause in route.ts Step 1)
// ---------------------------------------------------------------------------

type ChargeForSweep = {
  id: string;
  dueDate: Date;
  status: string;
  kind: string;
};

function shouldMarkOverdue(charge: ChargeForSweep, today: Date): boolean {
  return (
    charge.dueDate < today &&
    (charge.status === 'PENDING' || charge.status === 'PARTIAL') &&
    charge.kind !== 'PENALTY'
  );
}

// ---------------------------------------------------------------------------
// Pure helper: penalty eligibility filter
// (mirrors the WHERE clause in route.ts Step 2)
// ---------------------------------------------------------------------------

type ChargeForPenalty = {
  id: string;
  condominiumId: string;
  kind: string;
  status: string;
  dueDate: Date;
  childCharges: Array<{ kind: string }>;
};

function shouldApplyPenalty(
  charge: ChargeForPenalty,
  cutoff: Date,
): boolean {
  // kind must be BUDGET or ADJUSTMENT
  if (charge.kind !== 'BUDGET' && charge.kind !== 'ADJUSTMENT') return false;
  // status must be OVERDUE
  if (charge.status !== 'OVERDUE') return false;
  // dueDate must be before cutoff (dueDate + graceDays < today)
  if (charge.dueDate >= cutoff) return false;
  // must have no existing PENALTY child (idempotency guard)
  if (charge.childCharges.some((c) => c.kind === 'PENALTY')) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log('\nRunning daily-financial-sweep tests...\n');

  // ── Penalty math: PERCENTAGE ──────────────────────────────────────────────

  await test('PERCENTAGE penalty: 5% of 100 outstanding = 5.00', async () => {
    const outstanding = new Prisma.Decimal('100.00');
    const result = computePenaltyAmount(outstanding, 'PERCENTAGE', new Prisma.Decimal('5'));
    assert(
      result.equals(new Prisma.Decimal('5.00')),
      `Expected 5.00, got ${result}`,
    );
  });

  await test('PERCENTAGE penalty: 3% of 333.33 rounds to 2dp', async () => {
    const outstanding = new Prisma.Decimal('333.33');
    const result = computePenaltyAmount(outstanding, 'PERCENTAGE', new Prisma.Decimal('3'));
    // 333.33 * 3 / 100 = 9.9999, rounded to 2dp = 10.00
    assert(
      result.equals(new Prisma.Decimal('10.00')),
      `Expected 10.00, got ${result}`,
    );
  });

  await test('PERCENTAGE penalty: 10% of 250 = 25.00', async () => {
    const outstanding = new Prisma.Decimal('250.00');
    const result = computePenaltyAmount(outstanding, 'PERCENTAGE', new Prisma.Decimal('10'));
    assert(
      result.equals(new Prisma.Decimal('25.00')),
      `Expected 25.00, got ${result}`,
    );
  });

  // ── Penalty math: FLAT ────────────────────────────────────────────────────

  await test('FLAT penalty: flat 20 regardless of outstanding amount', async () => {
    const outstanding1 = new Prisma.Decimal('100.00');
    const outstanding2 = new Prisma.Decimal('999.99');
    const flat = new Prisma.Decimal('20');

    const r1 = computePenaltyAmount(outstanding1, 'FLAT', flat);
    const r2 = computePenaltyAmount(outstanding2, 'FLAT', flat);

    assert(r1.equals(new Prisma.Decimal('20')), `Expected 20, got ${r1}`);
    assert(r2.equals(new Prisma.Decimal('20')), `Expected 20 regardless of outstanding, got ${r2}`);
  });

  await test('FLAT penalty: flat 0.50 (fractional flat fee)', async () => {
    const outstanding = new Prisma.Decimal('100.00');
    const result = computePenaltyAmount(outstanding, 'FLAT', new Prisma.Decimal('0.50'));
    assert(result.equals(new Prisma.Decimal('0.50')), `Expected 0.50, got ${result}`);
  });

  // ── OVERDUE sweep WHERE clause ────────────────────────────────────────────

  await test('OVERDUE sweep: PENDING charge past dueDate should be marked OVERDUE', async () => {
    const today = new Date('2026-04-12');
    const charge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-03-01'), // past
      status: 'PENDING',
      kind: 'BUDGET',
    };
    assert(shouldMarkOverdue(charge, today), 'PENDING charge past due should be marked OVERDUE');
  });

  await test('OVERDUE sweep: PARTIAL charge past dueDate should be marked OVERDUE', async () => {
    const today = new Date('2026-04-12');
    const charge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-03-01'),
      status: 'PARTIAL',
      kind: 'BUDGET',
    };
    assert(shouldMarkOverdue(charge, today), 'PARTIAL charge past due should be marked OVERDUE');
  });

  await test('OVERDUE sweep: PENALTY kind charge is excluded from OVERDUE sweep', async () => {
    const today = new Date('2026-04-12');
    const penaltyCharge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-03-01'),
      status: 'PENDING',
      kind: 'PENALTY', // must be excluded
    };
    assert(!shouldMarkOverdue(penaltyCharge, today), 'PENALTY kind should be excluded from OVERDUE sweep');
  });

  await test('OVERDUE sweep: charge with future dueDate should NOT be swept', async () => {
    const today = new Date('2026-04-12');
    const futureCharge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-05-01'), // future
      status: 'PENDING',
      kind: 'BUDGET',
    };
    assert(!shouldMarkOverdue(futureCharge, today), 'Future-dated charge should not be swept');
  });

  await test('OVERDUE sweep: PAID charge should NOT be swept', async () => {
    const today = new Date('2026-04-12');
    const paidCharge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-03-01'),
      status: 'PAID',
      kind: 'BUDGET',
    };
    assert(!shouldMarkOverdue(paidCharge, today), 'PAID charge should not be swept');
  });

  await test('OVERDUE sweep: ADJUSTMENT kind charge past due should be swept', async () => {
    const today = new Date('2026-04-12');
    const charge: ChargeForSweep = {
      id: 'c1',
      dueDate: new Date('2026-03-01'),
      status: 'PENDING',
      kind: 'ADJUSTMENT',
    };
    assert(shouldMarkOverdue(charge, today), 'ADJUSTMENT kind should be swept like BUDGET');
  });

  // ── Idempotency guard ─────────────────────────────────────────────────────

  await test('idempotency: second run creates no more penalties (existing PENALTY child)', async () => {
    const cutoff = new Date('2026-03-01'); // dueDate must be before this
    const charge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'BUDGET',
      status: 'OVERDUE',
      dueDate: new Date('2026-02-01'),
      childCharges: [{ kind: 'PENALTY' }], // already has a penalty child
    };
    assert(!shouldApplyPenalty(charge, cutoff), 'Should skip charge that already has a PENALTY child');
  });

  await test('idempotency: first run creates penalty (no existing PENALTY child)', async () => {
    const cutoff = new Date('2026-03-01');
    const charge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'BUDGET',
      status: 'OVERDUE',
      dueDate: new Date('2026-02-01'),
      childCharges: [], // no existing penalty
    };
    assert(shouldApplyPenalty(charge, cutoff), 'Should apply penalty when no child PENALTY exists');
  });

  // ── Grace period ──────────────────────────────────────────────────────────

  await test('grace period: charge within grace period should NOT trigger penalty', async () => {
    // today = 2026-04-12, grace = 5 days
    // cutoff = 2026-04-07 (today - 5 days)
    const today = new Date('2026-04-12');
    const graceDays = 5;
    const graceMs = graceDays * 24 * 60 * 60 * 1000;
    const cutoff = new Date(today.getTime() - graceMs);

    const recentCharge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'BUDGET',
      status: 'OVERDUE',
      dueDate: new Date('2026-04-10'), // within grace period (after cutoff 2026-04-07)
      childCharges: [],
    };
    assert(!shouldApplyPenalty(recentCharge, cutoff), 'Charge within grace period should not trigger penalty');
  });

  await test('grace period: charge past grace period SHOULD trigger penalty', async () => {
    const today = new Date('2026-04-12');
    const graceDays = 5;
    const graceMs = graceDays * 24 * 60 * 60 * 1000;
    const cutoff = new Date(today.getTime() - graceMs);

    const oldCharge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'BUDGET',
      status: 'OVERDUE',
      dueDate: new Date('2026-03-01'), // well past grace period
      childCharges: [],
    };
    assert(shouldApplyPenalty(oldCharge, cutoff), 'Charge past grace period should trigger penalty');
  });

  await test('grace period: zero grace days means any OVERDUE charge qualifies', async () => {
    const today = new Date('2026-04-12');
    const cutoff = new Date(today.getTime()); // 0 grace days = cutoff is today

    const charge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'BUDGET',
      status: 'OVERDUE',
      dueDate: new Date('2026-04-11'), // yesterday
      childCharges: [],
    };
    assert(shouldApplyPenalty(charge, cutoff), 'With zero grace days, yesterday\'s charge should qualify');
  });

  // ── Kind filtering for penalty eligibility ───────────────────────────────

  await test('penalty eligibility: only BUDGET and ADJUSTMENT kinds qualify', async () => {
    const cutoff = new Date('2026-03-01');

    const penaltyCharge: ChargeForPenalty = {
      id: 'c1',
      condominiumId: 'condo-1',
      kind: 'PENALTY', // should not self-compound
      status: 'OVERDUE',
      dueDate: new Date('2026-02-01'),
      childCharges: [],
    };
    assert(!shouldApplyPenalty(penaltyCharge, cutoff), 'PENALTY kind should not generate more penalties');

    const budgetCharge: ChargeForPenalty = {
      ...penaltyCharge,
      kind: 'BUDGET',
    };
    assert(shouldApplyPenalty(budgetCharge, cutoff), 'BUDGET kind should qualify');

    const adjustmentCharge: ChargeForPenalty = {
      ...penaltyCharge,
      kind: 'ADJUSTMENT',
    };
    assert(shouldApplyPenalty(adjustmentCharge, cutoff), 'ADJUSTMENT kind should qualify');
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${'─'.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unexpected test runner error:', err);
  process.exit(1);
});
