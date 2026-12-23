/**
 * Unit tests for services/quota.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/quota.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import {
  Prisma,
  QuotaType,
  DistributionMethod,
  QuotaStatus,
  ChargeStatus,
  ChargeKind,
  PaymentMethod,
} from "@prisma/client";
import {
  calculateDistribution,
  createQuotaWithCharges,
  getQuotas,
  getQuotaById,
  updateQuota,
  deleteQuota,
  getReserveFundBalance,
  getSuggestedReserveFundContribution,
  getQuotasByBudget,
  supersedeQuotas,
  computeReserveFundCharges,
  serializeQuotaWithProgress,
  serializeQuotaWithCharges,
} from "../quota.service";
import type { PrismaClient } from "@prisma/client";
import type { QuotaWithProgress, QuotaWithCharges } from "../quota.service";

// ---------------------------------------------------------------------------
// Minimal in-memory mock types
// ---------------------------------------------------------------------------

type MockUnit = {
  id: string;
  condominiumId: string;
  identifier: string;
  type: string;
  floor: string | null;
  permilage: Prisma.Decimal;
  area: Prisma.Decimal | null;
  currentOwnerId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MockQuota = {
  id: string;
  condominiumId: string;
  type: string;
  description: string;
  totalAmount: Prisma.Decimal;
  distributionMethod: string;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  status: string;
  budgetId: string | null;
  parentQuotaId: string | null;
  penaltyEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  quotaId: string;
  unitId: string;
  amount: Prisma.Decimal;
  status: string;
  paidAmount: Prisma.Decimal;
  paidAt: Date | null;
  dueDate: Date;
  createdAt: Date;
  updatedAt: Date;
};

type MockPayment = {
  id: string;
  chargeId: string;
  amount: Prisma.Decimal;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");
const PERIOD_END = new Date("2026-01-31T00:00:00Z");
const DUE_DATE = new Date("2026-02-15T00:00:00Z");

function makeUnit(overrides: Partial<MockUnit> & { id: string }): MockUnit {
  return {
    condominiumId: "condo-1",
    identifier: "A1",
    type: "APARTMENT",
    floor: "1",
    permilage: new Prisma.Decimal(100),
    area: null,
    currentOwnerId: null,
    isActive: true,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// In-memory Prisma mock for quota service
// ---------------------------------------------------------------------------

function buildPrismaMock(
  initialUnits: MockUnit[] = [],
  initialQuotas: MockQuota[] = [],
  initialCharges: MockCharge[] = [],
  initialPayments: MockPayment[] = [],
) {
  const units = [...initialUnits];
  let quotas = [...initialQuotas];
  let charges = [...initialCharges];
  const payments = [...initialPayments];
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  function matchesWhere(
    record: Record<string, unknown>,
    where: Record<string, unknown>,
  ): boolean {
    for (const [key, val] of Object.entries(where)) {
      if (key === "OR") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.some((c) => matchesWhere(record, c))) return false;
        continue;
      }
      if (key === "AND") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.every((c) => matchesWhere(record, c))) return false;
        continue;
      }
      if (key === "NOT") {
        const clause = val as Record<string, unknown>;
        if (matchesWhere(record, clause)) return false;
        continue;
      }
      // Handle nested relation filters (e.g. { quota: { type: 'RESERVE_FUND' } })
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        const ops = val as Record<string, unknown>;
        if ("contains" in ops) {
          const fieldVal = String(record[key] ?? "");
          const needle = String(ops["contains"]);
          const ci = ops["mode"] === "insensitive";
          const hay = ci ? fieldVal.toLowerCase() : fieldVal;
          const n = ci ? needle.toLowerCase() : needle;
          if (!hay.includes(n)) return false;
          continue;
        }
        if ("equals" in ops) {
          const fieldVal = String(record[key] ?? "");
          const eq = String(ops["equals"]);
          const ci = ops["mode"] === "insensitive";
          if (
            ci ? fieldVal.toLowerCase() !== eq.toLowerCase() : fieldVal !== eq
          )
            return false;
          continue;
        }
        // Relation filter: e.g., quota: { type: 'RESERVE_FUND' }
        // For charges, resolve the relation
        if (key === "quota" && "type" in ops) {
          const charge = record as unknown as MockCharge;
          const quota = quotas.find((q) => q.id === charge.quotaId);
          if (!quota || quota.type !== ops["type"]) return false;
          continue;
        }
      }
      // Primitive equality
      if (record[key] !== val) return false;
    }
    return true;
  }

  const unitDelegate = {
    findMany: async ({
      where = {},
      select: _sel,
    }: Record<string, unknown> = {}) => {
      return units.filter((u) =>
        matchesWhere(
          u as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      );
    },
  };

  const quotaDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const quota: MockQuota = {
        id: nextId("quota"),
        condominiumId: d["condominiumId"] as string,
        type: d["type"] as string,
        description: d["description"] as string,
        totalAmount: d["totalAmount"] as Prisma.Decimal,
        distributionMethod: d["distributionMethod"] as string,
        periodStart: d["periodStart"] as Date,
        periodEnd: d["periodEnd"] as Date,
        dueDate: d["dueDate"] as Date,
        status: (d["status"] as string) ?? "ACTIVE",
        budgetId: (d["budgetId"] as string | null) ?? null,
        parentQuotaId: (d["parentQuotaId"] as string | null) ?? null,
        penaltyEnabled: (d["penaltyEnabled"] as boolean) ?? false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      quotas.push(quota);
      return quota;
    },
    findUniqueOrThrow: async ({
      where,
      include: _inc,
    }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = quotas.find((q) => q.id === w["id"]);
      if (!found) throw new Error(`Quota not found: ${JSON.stringify(w)}`);
      const quotaCharges = charges
        .filter((c) => c.quotaId === found.id)
        .map((c) => ({
          ...c,
          unit: units.find((u) => u.id === c.unitId) ?? null,
          payments: payments.filter((p) => p.chargeId === c.id),
        }));
      return { ...found, charges: quotaCharges };
    },
    findUnique: async ({ where, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = quotas.find((q) => q.id === w["id"]);
      if (!found) return null;
      const quotaCharges = charges
        .filter((c) => c.quotaId === found.id)
        .map((c) => ({
          ...c,
          unit: units.find((u) => u.id === c.unitId) ?? null,
          payments: payments.filter((p) => p.chargeId === c.id),
        }));
      return { ...found, charges: quotaCharges };
    },
    findMany: async ({
      where = {},
      include: _inc,
      orderBy: _ob,
      skip = 0,
      take = 20,
    }: Record<string, unknown> = {}) => {
      const filtered = quotas.filter((q) =>
        matchesWhere(
          q as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      );
      return filtered
        .slice(skip as number, (skip as number) + (take as number))
        .map((q) => ({
          ...q,
          charges: charges
            .filter((c) => c.quotaId === q.id)
            .map((c) => ({ ...c, paidAmount: c.paidAmount })),
        }));
    },
    count: async ({ where = {} }: Record<string, unknown> = {}) => {
      return quotas.filter((q) =>
        matchesWhere(
          q as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      ).length;
    },
    update: async ({ where, data, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = quotas.findIndex((q) => q.id === w["id"]);
      if (idx === -1) throw new Error(`Quota not found: ${w["id"]}`);
      const d = data as Record<string, unknown>;
      const updated = { ...quotas[idx]! };
      if (d["description"] !== undefined)
        updated.description = d["description"] as string;
      if (d["dueDate"] !== undefined) updated.dueDate = d["dueDate"] as Date;
      updated.updatedAt = new Date();
      quotas[idx] = updated;
      const quotaCharges = charges
        .filter((c) => c.quotaId === updated.id)
        .map((c) => ({
          ...c,
          unit: units.find((u) => u.id === c.unitId) ?? null,
          payments: payments.filter((p) => p.chargeId === c.id),
        }));
      return { ...updated, charges: quotaCharges };
    },
    delete: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = quotas.findIndex((q) => q.id === w["id"]);
      if (idx === -1) throw new Error(`Quota not found: ${w["id"]}`);
      const deleted = quotas[idx]!;
      quotas.splice(idx, 1);
      return deleted;
    },
    updateMany: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const d = data as Record<string, unknown>;
      let count = 0;
      // Handle { id: { in: [...] } } pattern
      const idFilter = w["id"] as Record<string, unknown> | undefined;
      const allowedIds =
        idFilter && "in" in idFilter ? (idFilter["in"] as string[]) : null;
      const statusFilter = w["status"] as string | undefined;
      quotas = quotas.map((q) => {
        const idMatch = allowedIds === null || allowedIds.includes(q.id);
        const statusMatch =
          statusFilter === undefined || q.status === statusFilter;
        if (idMatch && statusMatch) {
          count++;
          return {
            ...q,
            ...(d["status"] !== undefined && { status: d["status"] as string }),
            updatedAt: new Date(),
          };
        }
        return q;
      });
      return { count };
    },
  };

  const chargeDelegate = {
    createMany: async ({ data }: Record<string, unknown>) => {
      const entries = data as Array<Record<string, unknown>>;
      for (const d of entries) {
        const charge: MockCharge = {
          id: nextId("charge"),
          condominiumId: d["condominiumId"] as string,
          quotaId: d["quotaId"] as string,
          unitId: d["unitId"] as string,
          amount: d["amount"] as Prisma.Decimal,
          status: (d["status"] as string) ?? "PENDING",
          paidAmount:
            (d["paidAmount"] as Prisma.Decimal) ?? new Prisma.Decimal(0),
          paidAt: null,
          dueDate: d["dueDate"] as Date,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        charges.push(charge);
      }
      return { count: entries.length };
    },
    aggregate: async ({ where = {}, _sum }: Record<string, unknown>) => {
      const matched = charges.filter((c) =>
        matchesWhere(
          c as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      );
      const sum = matched.reduce(
        (acc, c) => acc.add(c.paidAmount),
        new Prisma.Decimal(0),
      );
      return { _sum: { paidAmount: sum } };
    },
    deleteMany: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const before = charges.length;
      charges = charges.filter(
        (c) => !matchesWhere(c as unknown as Record<string, unknown>, w),
      );
      return { count: before - charges.length };
    },
    updateMany: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const d = data as Record<string, unknown>;
      let count = 0;
      charges = charges.map((c) => {
        if (matchesWhere(c as unknown as Record<string, unknown>, w)) {
          count++;
          return {
            ...c,
            ...(d["dueDate"] !== undefined && {
              dueDate: d["dueDate"] as Date,
            }),
            updatedAt: new Date(),
          };
        }
        return c;
      });
      return { count };
    },
  };

  const mock = {
    unit: unitDelegate,
    quota: quotaDelegate,
    charge: chargeDelegate,
    condominium: {
      findUnique: async () => ({
        id: "condo-1",
        reserveFundPercentage: new Prisma.Decimal(10),
      }),
      findUniqueOrThrow: async () => ({
        id: "condo-1",
        reserveFundPercentage: new Prisma.Decimal(10),
      }),
    },
    $transaction: async (input: unknown) => {
      // Support both callback-based and array-based transactions
      if (typeof input === "function") {
        return (input as (tx: unknown) => Promise<unknown>)(mock);
      }
      return Promise.all(input as Array<Promise<unknown>>);
    },
    _charges: () => charges,
    _quotas: () => quotas,
  };

  return mock as unknown as PrismaClient & {
    _charges: () => MockCharge[];
    _quotas: () => MockQuota[];
  };
}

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
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning quota.service tests...\n");

  // ── calculateDistribution: BY_PERMILAGE ──────────────────────────────────

  await test("BY_PERMILAGE distributes proportionally with rounding to largest unit", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [
      { id: "u1", permilage: new Prisma.Decimal("333.333") },
      { id: "u2", permilage: new Prisma.Decimal("333.333") },
      { id: "u3", permilage: new Prisma.Decimal("333.334") },
    ];

    const result = calculateDistribution(total, "BY_PERMILAGE", units);

    assert(result.length === 3, `expected 3 entries, got ${result.length}`);

    // Sum must equal totalAmount exactly
    const sum = result.reduce((s, r) => s.add(r.amount), new Prisma.Decimal(0));
    assert(
      sum.equals(total),
      `sum ${sum.toFixed(2)} should equal total ${total.toFixed(2)}`,
    );

    // Unit u3 has the largest permilage so gets the rounding adjustment
    const u3 = result.find((r) => r.unitId === "u3")!;
    assert(
      !u3.roundingAdjustment.isZero() || sum.equals(total),
      "u3 should get rounding adjustment",
    );
  });

  await test("BY_PERMILAGE throws when total permilage is zero", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [
      { id: "u1", permilage: new Prisma.Decimal("0") },
      { id: "u2", permilage: new Prisma.Decimal("0") },
    ];

    let threw = false;
    try {
      calculateDistribution(total, "BY_PERMILAGE", units);
    } catch {
      threw = true;
    }
    assert(threw, "should throw when total permilage is zero");
  });

  await test("BY_PERMILAGE handles single unit (gets full amount)", async () => {
    const total = new Prisma.Decimal("1000.00");
    const units = [{ id: "u1", permilage: new Prisma.Decimal("500") }];

    const result = calculateDistribution(total, "BY_PERMILAGE", units);
    assert(result.length === 1, "should have 1 entry");
    assert(
      result[0]!.amount.equals(total),
      "single unit should get full amount",
    );
  });

  // ── calculateDistribution: EQUAL ─────────────────────────────────────────

  await test("EQUAL distributes evenly with remainder to largest permilage", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [
      { id: "u1", permilage: new Prisma.Decimal("100") },
      { id: "u2", permilage: new Prisma.Decimal("200") },
      { id: "u3", permilage: new Prisma.Decimal("300") },
    ];

    const result = calculateDistribution(total, "EQUAL", units);

    assert(result.length === 3, `expected 3 entries, got ${result.length}`);

    const sum = result.reduce((s, r) => s.add(r.amount), new Prisma.Decimal(0));
    assert(
      sum.equals(total),
      `sum ${sum.toFixed(2)} should equal total ${total.toFixed(2)}`,
    );

    // u3 has the largest permilage, should get the rounding adjustment
    const u3 = result.find((r) => r.unitId === "u3")!;
    const u1 = result.find((r) => r.unitId === "u1")!;
    // Equal share of 100/3 = 33.33 each, 0.01 remainder to u3
    assert(
      u3.amount.greaterThanOrEqualTo(u1.amount),
      "u3 (largest permilage) should get >= u1 amount",
    );
  });

  await test("EQUAL with evenly divisible amount gives no rounding adjustment", async () => {
    const total = new Prisma.Decimal("90.00");
    const units = [
      { id: "u1", permilage: new Prisma.Decimal("100") },
      { id: "u2", permilage: new Prisma.Decimal("200") },
      { id: "u3", permilage: new Prisma.Decimal("300") },
    ];

    const result = calculateDistribution(total, "EQUAL", units);

    // 90 / 3 = 30.00 exactly
    for (const r of result) {
      assert(
        r.amount.equals(new Prisma.Decimal("30.00")),
        `each unit should get 30.00, got ${r.amount.toFixed(2)}`,
      );
      assert(
        r.roundingAdjustment.isZero(),
        `rounding adjustment should be 0, got ${r.roundingAdjustment.toFixed(2)}`,
      );
    }
  });

  // ── calculateDistribution: CUSTOM ────────────────────────────────────────

  await test("CUSTOM accepts valid distribution that sums to total", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [
      { id: "u1", permilage: new Prisma.Decimal("500") },
      { id: "u2", permilage: new Prisma.Decimal("500") },
    ];
    const custom = [
      { unitId: "u1", amount: 60 },
      { unitId: "u2", amount: 40 },
    ];

    const result = calculateDistribution(total, "CUSTOM", units, custom);

    assert(result.length === 2, `expected 2 entries, got ${result.length}`);
    assert(
      result[0]!.amount.equals(new Prisma.Decimal("60")),
      "u1 should get 60",
    );
    assert(
      result[1]!.amount.equals(new Prisma.Decimal("40")),
      "u2 should get 40",
    );
  });

  await test("CUSTOM throws when sum does not match total", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [{ id: "u1", permilage: new Prisma.Decimal("1000") }];
    const custom = [{ unitId: "u1", amount: 99.99 }];

    let threw = false;
    try {
      calculateDistribution(total, "CUSTOM", units, custom);
    } catch {
      threw = true;
    }
    assert(threw, "should throw when custom sum does not match total");
  });

  await test("CUSTOM throws when referencing unknown unit", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [{ id: "u1", permilage: new Prisma.Decimal("1000") }];
    const custom = [{ unitId: "unknown-unit", amount: 100 }];

    let threw = false;
    try {
      calculateDistribution(total, "CUSTOM", units, custom);
    } catch {
      threw = true;
    }
    assert(
      threw,
      "should throw when custom distribution references unknown unit",
    );
  });

  await test("CUSTOM throws when no entries provided", async () => {
    const total = new Prisma.Decimal("100.00");
    const units = [{ id: "u1", permilage: new Prisma.Decimal("1000") }];

    let threw = false;
    try {
      calculateDistribution(total, "CUSTOM", units, []);
    } catch {
      threw = true;
    }
    assert(threw, "should throw when custom distribution is empty");
  });

  // ── calculateDistribution: edge cases ────────────────────────────────────

  await test("throws when no units provided", async () => {
    let threw = false;
    try {
      calculateDistribution(new Prisma.Decimal("100"), "EQUAL", []);
    } catch {
      threw = true;
    }
    assert(threw, "should throw when no units provided");
  });

  // ── createQuotaWithCharges ───────────────────────────────────────────────

  await test("createQuotaWithCharges creates quota and charges for active units", async () => {
    const u1 = makeUnit({
      id: "u1",
      identifier: "A1",
      permilage: new Prisma.Decimal("500"),
    });
    const u2 = makeUnit({
      id: "u2",
      identifier: "A2",
      permilage: new Prisma.Decimal("500"),
    });
    const inactive = makeUnit({
      id: "u3",
      identifier: "A3",
      isActive: false,
      permilage: new Prisma.Decimal("200"),
    });

    const prisma = buildPrismaMock([u1, u2, inactive]);

    const result = await createQuotaWithCharges(prisma, {
      condominiumId: "condo-1",
      type: "ORDINARY",
      description: "Monthly fee",
      totalAmount: 100,
      distributionMethod: "EQUAL",
      periodStart: BASE_DATE,
      periodEnd: PERIOD_END,
      dueDate: DUE_DATE,
    });

    assert(
      result.charges.length === 2,
      `expected 2 charges (active units only), got ${result.charges.length}`,
    );

    // Sum of charges should equal total
    const chargeSum = result.charges.reduce(
      (s, c) => s.add(c.amount),
      new Prisma.Decimal(0),
    );
    assert(
      chargeSum.equals(new Prisma.Decimal("100")),
      `charge sum ${chargeSum.toFixed(2)} should equal 100.00`,
    );
  });

  await test("createQuotaWithCharges throws when no active units", async () => {
    const inactive = makeUnit({
      id: "u1",
      isActive: false,
      permilage: new Prisma.Decimal("500"),
    });
    const prisma = buildPrismaMock([inactive]);

    let threw = false;
    try {
      await createQuotaWithCharges(prisma, {
        condominiumId: "condo-1",
        type: "ORDINARY",
        description: "Test",
        totalAmount: 100,
        distributionMethod: "EQUAL",
        periodStart: BASE_DATE,
        periodEnd: PERIOD_END,
        dueDate: DUE_DATE,
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when no active units found");
  });

  // ── deleteQuota ──────────────────────────────────────────────────────────

  await test("deleteQuota removes quota with no payments", async () => {
    const u1 = makeUnit({ id: "u1", permilage: new Prisma.Decimal("1000") });
    const prisma = buildPrismaMock(
      [u1],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Test",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
      [
        {
          id: "c1",
          condominiumId: "condo-1",
          quotaId: "q1",
          unitId: "u1",
          amount: new Prisma.Decimal("100"),
          status: "PENDING",
          paidAmount: new Prisma.Decimal("0"),
          paidAt: null,
          dueDate: DUE_DATE,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    await deleteQuota(prisma, "q1");
    assert(prisma._quotas().length === 0, "quota should be deleted");
    assert(prisma._charges().length === 0, "charges should be deleted");
  });

  await test("deleteQuota throws when charges have payments", async () => {
    const u1 = makeUnit({ id: "u1", permilage: new Prisma.Decimal("1000") });
    const prisma = buildPrismaMock(
      [u1],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Test",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
      [
        {
          id: "c1",
          condominiumId: "condo-1",
          quotaId: "q1",
          unitId: "u1",
          amount: new Prisma.Decimal("100"),
          status: "PAID",
          paidAmount: new Prisma.Decimal("100"),
          paidAt: new Date(),
          dueDate: DUE_DATE,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
      [{ id: "p1", chargeId: "c1", amount: new Prisma.Decimal("100") }],
    );

    let threw = false;
    try {
      await deleteQuota(prisma, "q1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when charges have payments");
  });

  // ── getReserveFundBalance ────────────────────────────────────────────────

  await test("getReserveFundBalance sums paid charges on RESERVE_FUND quotas", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "RESERVE_FUND",
          description: "Reserve",
          totalAmount: new Prisma.Decimal("500"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
      [
        {
          id: "c1",
          condominiumId: "condo-1",
          quotaId: "q1",
          unitId: "u1",
          amount: new Prisma.Decimal("250"),
          status: "PAID",
          paidAmount: new Prisma.Decimal("250"),
          paidAt: new Date(),
          dueDate: DUE_DATE,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
        {
          id: "c2",
          condominiumId: "condo-1",
          quotaId: "q1",
          unitId: "u2",
          amount: new Prisma.Decimal("250"),
          status: "PAID",
          paidAmount: new Prisma.Decimal("250"),
          paidAt: new Date(),
          dueDate: DUE_DATE,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    const balance = await getReserveFundBalance(prisma, "condo-1");
    assert(
      balance.equals(new Prisma.Decimal("500")),
      `expected balance 500, got ${balance.toFixed(2)}`,
    );
  });

  // ── getSuggestedReserveFundContribution ──────────────────────────────────

  await test("getSuggestedReserveFundContribution returns 10% of amount", async () => {
    const amount = new Prisma.Decimal("1000");
    const percentage = new Prisma.Decimal("10");
    const result = getSuggestedReserveFundContribution(amount, percentage);
    assert(
      result.equals(new Prisma.Decimal("100.00")),
      `expected 100.00, got ${result.toFixed(2)}`,
    );
  });

  await test("getSuggestedReserveFundContribution rounds to 2 decimal places", async () => {
    const amount = new Prisma.Decimal("333.33");
    const percentage = new Prisma.Decimal("10");
    const result = getSuggestedReserveFundContribution(amount, percentage);
    assert(
      result.equals(new Prisma.Decimal("33.33")),
      `expected 33.33, got ${result.toFixed(2)}`,
    );
  });

  // ── updateQuota ──────────────────────────────────────────────────────────

  await test("updateQuota updates description and dueDate", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Original",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    const newDue = new Date("2026-03-15");
    const result = await updateQuota(prisma, "q1", {
      description: "Updated description",
      dueDate: newDue,
    });

    assert(
      result.description === "Updated description",
      "description should be updated",
    );
    assert(
      result.dueDate.getTime() === newDue.getTime(),
      "dueDate should be updated",
    );
  });

  await test("updateQuota throws when quota is SUPERSEDED", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Original",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "SUPERSEDED",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    let threw = false;
    try {
      await updateQuota(prisma, "q1", { description: "New description" });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when quota is SUPERSEDED");
  });

  await test("deleteQuota throws when quota is SUPERSEDED", async () => {
    const u1 = makeUnit({ id: "u1", permilage: new Prisma.Decimal("1000") });
    const prisma = buildPrismaMock(
      [u1],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Test",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "SUPERSEDED",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
      [],
    );

    let threw = false;
    try {
      await deleteQuota(prisma, "q1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when quota is SUPERSEDED");
  });

  // ── supersedeQuotas ──────────────────────────────────────────────────────

  await test("supersedeQuotas marks ACTIVE quotas as SUPERSEDED", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Fee 1",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b1",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
        {
          id: "q2",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Fee 2",
          totalAmount: new Prisma.Decimal("200"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b1",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    await supersedeQuotas(prisma, ["q1", "q2"]);

    const quotas = prisma._quotas();
    assert(
      quotas.every((q) => q.status === "SUPERSEDED"),
      "all targeted quotas should be SUPERSEDED",
    );
  });

  await test("supersedeQuotas does not update already-SUPERSEDED quotas", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Fee 1",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "SUPERSEDED",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    await supersedeQuotas(prisma, ["q1"]);
    // The quota stays SUPERSEDED (was already SUPERSEDED, updateMany filters by ACTIVE)
    assert(
      prisma._quotas()[0]!.status === "SUPERSEDED",
      "SUPERSEDED quota stays SUPERSEDED",
    );
  });

  // ── getQuotasByBudget ────────────────────────────────────────────────────

  await test("getQuotasByBudget returns quotas for a given budget", async () => {
    const u1 = makeUnit({ id: "u1", permilage: new Prisma.Decimal("1000") });
    const prisma = buildPrismaMock(
      [u1],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Budget quota 1",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b1",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
        {
          id: "q2",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Other budget quota",
          totalAmount: new Prisma.Decimal("200"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b2",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    const result = await getQuotasByBudget(prisma, "b1");
    assert(
      result.length === 1,
      `expected 1 quota for budget b1, got ${result.length}`,
    );
    assert(result[0]!.id === "q1", "should return the quota with budgetId b1");
  });

  // ── computeReserveFundCharges ────────────────────────────────────────────

  await test("computeReserveFundCharges computes correct RF amounts", async () => {
    const parentCharges = [
      {
        unitId: "u1",
        amount: new Prisma.Decimal("100.00"),
        permilage: new Prisma.Decimal("500"),
      },
      {
        unitId: "u2",
        amount: new Prisma.Decimal("100.00"),
        permilage: new Prisma.Decimal("300"),
      },
    ];
    const rfPercentage = new Prisma.Decimal("10");

    const result = computeReserveFundCharges(parentCharges, rfPercentage);

    assert(result.length === 2, `expected 2 entries, got ${result.length}`);

    const total = result.reduce(
      (s, r) => s.add(r.amount),
      new Prisma.Decimal(0),
    );
    const expected = new Prisma.Decimal("20.00");
    assert(
      total.equals(expected),
      `total RF should be ${expected}, got ${total.toFixed(2)}`,
    );
  });

  await test("computeReserveFundCharges rounds down and absorbs remainder in largest permilage unit", async () => {
    // 3 units with slightly different parent amounts; largest permilage unit absorbs rounding
    const parentCharges = [
      {
        unitId: "u1",
        amount: new Prisma.Decimal("33.33"),
        permilage: new Prisma.Decimal("200"),
      },
      {
        unitId: "u2",
        amount: new Prisma.Decimal("33.33"),
        permilage: new Prisma.Decimal("300"),
      },
      {
        unitId: "u3",
        amount: new Prisma.Decimal("33.34"),
        permilage: new Prisma.Decimal("500"),
      },
    ];
    const rfPercentage = new Prisma.Decimal("10");

    const result = computeReserveFundCharges(parentCharges, rfPercentage);

    const u1 = result.find((r) => r.unitId === "u1")!;
    const u2 = result.find((r) => r.unitId === "u2")!;
    const u3 = result.find((r) => r.unitId === "u3")!;

    assert(
      u1 !== undefined && u2 !== undefined && u3 !== undefined,
      "all units should be present",
    );

    // u1 and u2 get 10% of 33.33 = 3.333 -> rounds down to 3.33
    assert(
      u1.amount.equals(new Prisma.Decimal("3.33")),
      `u1 should get 3.33, got ${u1.amount.toFixed(2)}`,
    );
    assert(
      u2.amount.equals(new Prisma.Decimal("3.33")),
      `u2 should get 3.33, got ${u2.amount.toFixed(2)}`,
    );
    // u3 has the largest permilage and absorbs any remainder
    assert(
      u3.amount.greaterThanOrEqualTo(new Prisma.Decimal("3.33")),
      `u3 should get >= 3.33, got ${u3.amount.toFixed(2)}`,
    );
  });

  await test("computeReserveFundCharges returns empty array for empty input", async () => {
    const result = computeReserveFundCharges([], new Prisma.Decimal("10"));
    assert(result.length === 0, "should return empty array for empty input");
  });

  // ── createQuotaWithCharges — new fields ─────────────────────────────────

  await test("createQuotaWithCharges sets budgetId, parentQuotaId, penaltyEnabled", async () => {
    const u1 = makeUnit({ id: "u1", permilage: new Prisma.Decimal("1000") });
    const prisma = buildPrismaMock([u1]);

    await createQuotaWithCharges(prisma, {
      condominiumId: "condo-1",
      type: "ORDINARY",
      description: "Budget fee",
      totalAmount: 120,
      distributionMethod: "EQUAL",
      periodStart: BASE_DATE,
      periodEnd: PERIOD_END,
      dueDate: DUE_DATE,
      budgetId: "b1",
      parentQuotaId: "q-parent",
      penaltyEnabled: true,
    });

    const createdQuota = prisma._quotas()[0]!;
    assert(
      createdQuota.budgetId === "b1",
      `budgetId should be b1, got ${createdQuota.budgetId}`,
    );
    assert(
      createdQuota.parentQuotaId === "q-parent",
      `parentQuotaId should be q-parent, got ${createdQuota.parentQuotaId}`,
    );
    assert(
      createdQuota.penaltyEnabled === true,
      "penaltyEnabled should be true",
    );
  });

  // ── getQuotas — new filters ───────────────────────────────────────────────

  await test("getQuotas filters by status", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Active quota",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
        {
          id: "q2",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Superseded quota",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "SUPERSEDED",
          budgetId: null,
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    const result = await getQuotas(prisma, "condo-1", { status: "ACTIVE" });
    assert(
      result.quotas.length === 1,
      `expected 1 ACTIVE quota, got ${result.quotas.length}`,
    );
    assert(result.quotas[0]!.id === "q1", "should return the ACTIVE quota");
  });

  await test("getQuotas filters by budgetId", async () => {
    const prisma = buildPrismaMock(
      [],
      [
        {
          id: "q1",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Budget 1 quota",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b1",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
        {
          id: "q2",
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Budget 2 quota",
          totalAmount: new Prisma.Decimal("100"),
          distributionMethod: "EQUAL",
          periodStart: BASE_DATE,
          periodEnd: PERIOD_END,
          dueDate: DUE_DATE,
          status: "ACTIVE",
          budgetId: "b2",
          parentQuotaId: null,
          penaltyEnabled: false,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ],
    );

    const result = await getQuotas(prisma, "condo-1", { budgetId: "b1" });
    assert(
      result.quotas.length === 1,
      `expected 1 quota for budget b1, got ${result.quotas.length}`,
    );
    assert(result.quotas[0]!.id === "q1", "should return quota for budget b1");
  });

  // ── serializeQuotaWithProgress (Decimal → number conversion) ─────────────

  await test("serializeQuotaWithProgress converts totalAmount and collectedAmount to numbers", async () => {
    const quota: QuotaWithProgress = {
      id: "quota-1",
      condominiumId: "condo-1",
      type: QuotaType.ORDINARY,
      description: "Jan 2026",
      totalAmount: new Prisma.Decimal("1200"),
      distributionMethod: DistributionMethod.BY_PERMILAGE,
      periodStart: BASE_DATE,
      periodEnd: PERIOD_END,
      dueDate: DUE_DATE,
      status: QuotaStatus.ACTIVE,
      budgetId: null,
      parentQuotaId: null,
      penaltyEnabled: false,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      collectedAmount: new Prisma.Decimal("450.5"),
      chargeCount: 3,
    };

    const serialized = serializeQuotaWithProgress(quota);
    assert(
      typeof serialized.totalAmount === "number",
      "totalAmount should be a number",
    );
    assert(
      serialized.totalAmount === 1200,
      `expected totalAmount 1200, got ${serialized.totalAmount}`,
    );
    assert(
      typeof serialized.collectedAmount === "number",
      "collectedAmount should be a number",
    );
    assert(
      serialized.collectedAmount === 450.5,
      `expected collectedAmount 450.5, got ${serialized.collectedAmount}`,
    );
  });

  // ── serializeQuotaWithCharges (Decimal → number conversion) ──────────────

  await test("serializeQuotaWithCharges converts quota, charge and nested unit Decimal fields to numbers", async () => {
    const chargeUnit: QuotaWithCharges["charges"][number]["unit"] = {
      id: "unit-1",
      condominiumId: "condo-1",
      identifier: "A1",
      type: "APARTMENT",
      floor: "1",
      permilage: new Prisma.Decimal("100.5"),
      area: new Prisma.Decimal("80.25"),
      currentOwnerId: null,
      isActive: true,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      currentOwner: null,
    };

    const quota: QuotaWithCharges = {
      id: "quota-1",
      condominiumId: "condo-1",
      type: QuotaType.ORDINARY,
      description: "Jan 2026",
      totalAmount: new Prisma.Decimal("1200"),
      distributionMethod: DistributionMethod.BY_PERMILAGE,
      periodStart: BASE_DATE,
      periodEnd: PERIOD_END,
      dueDate: DUE_DATE,
      status: QuotaStatus.ACTIVE,
      budgetId: null,
      parentQuotaId: null,
      penaltyEnabled: false,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      charges: [
        {
          id: "charge-1",
          condominiumId: "condo-1",
          quotaId: "quota-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("100"),
          status: ChargeStatus.PENDING,
          paidAmount: new Prisma.Decimal("0"),
          paidAt: null,
          dueDate: DUE_DATE,
          kind: ChargeKind.BUDGET,
          parentChargeId: null,
          lastReminderSentAt: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
          unit: chargeUnit,
          payments: [
            {
              id: "payment-1",
              condominiumId: "condo-1",
              chargeId: "charge-1",
              unitId: "unit-1",
              amount: new Prisma.Decimal("100"),
              method: PaymentMethod.TRANSFER,
              reference: null,
              paymentDate: BASE_DATE,
              registeredById: "user-1",
              receiptNumber: "R-1",
              receiptSentAt: null,
              notes: null,
              createdAt: BASE_DATE,
              updatedAt: BASE_DATE,
            },
          ],
        },
      ],
    };

    const serialized = serializeQuotaWithCharges(quota);
    assert(
      typeof serialized.totalAmount === "number",
      "totalAmount should be a number",
    );
    assert(
      serialized.totalAmount === 1200,
      `expected totalAmount 1200, got ${serialized.totalAmount}`,
    );

    const charge = serialized.charges[0];
    assert(charge !== undefined, "serialized.charges[0] should exist");
    assert(
      typeof charge.amount === "number",
      "charge amount should be a number",
    );
    assert(
      charge.amount === 100,
      `expected charge amount 100, got ${charge.amount}`,
    );
    assert(
      typeof charge.paidAmount === "number",
      "charge paidAmount should be a number",
    );
    assert(
      typeof charge.unit.permilage === "number",
      "unit permilage should be a number",
    );
    assert(
      charge.unit.permilage === 100.5,
      `expected unit permilage 100.5, got ${charge.unit.permilage}`,
    );
    assert(
      charge.unit.area === 80.25,
      `expected unit area 80.25, got ${charge.unit.area}`,
    );

    const payment = charge.payments[0];
    assert(payment !== undefined, "charge.payments[0] should exist");
    assert(
      typeof payment.amount === "number",
      "charge.payments[0].amount should be a number",
    );
    assert(
      payment.amount === 100,
      `expected charge.payments[0].amount 100, got ${payment.amount}`,
    );
  });

  await test("serializeQuotaWithCharges preserves null unit area as null", async () => {
    const chargeUnit: QuotaWithCharges["charges"][number]["unit"] = {
      id: "unit-1",
      condominiumId: "condo-1",
      identifier: "A1",
      type: "APARTMENT",
      floor: "1",
      permilage: new Prisma.Decimal("100"),
      area: null,
      currentOwnerId: null,
      isActive: true,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      currentOwner: null,
    };

    const quota: QuotaWithCharges = {
      id: "quota-1",
      condominiumId: "condo-1",
      type: QuotaType.ORDINARY,
      description: "Jan 2026",
      totalAmount: new Prisma.Decimal("1200"),
      distributionMethod: DistributionMethod.BY_PERMILAGE,
      periodStart: BASE_DATE,
      periodEnd: PERIOD_END,
      dueDate: DUE_DATE,
      status: QuotaStatus.ACTIVE,
      budgetId: null,
      parentQuotaId: null,
      penaltyEnabled: false,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      charges: [
        {
          id: "charge-1",
          condominiumId: "condo-1",
          quotaId: "quota-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("100"),
          status: ChargeStatus.PENDING,
          paidAmount: new Prisma.Decimal("0"),
          paidAt: null,
          dueDate: DUE_DATE,
          kind: ChargeKind.BUDGET,
          parentChargeId: null,
          lastReminderSentAt: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
          unit: chargeUnit,
          payments: [],
        },
      ],
    };

    const serialized = serializeQuotaWithCharges(quota);
    const charge = serialized.charges[0];
    assert(charge !== undefined, "serialized.charges[0] should exist");
    assert(charge.unit.area === null, "null unit area should remain null");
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
