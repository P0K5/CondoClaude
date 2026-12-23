/**
 * Unit tests for services/payment.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/payment.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from "@prisma/client";
import {
  allocatePayment,
  registerPayment,
  serializePaymentWithDetails,
  serializePaymentWithCharge,
} from "../payment.service";
import type { PrismaClient } from "@prisma/client";
import type {
  ChargeForAllocation,
  PaymentWithDetails,
  PaymentWithCharge,
} from "../payment.service";

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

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
  condominiumId: string;
  chargeId: string;
  unitId: string;
  amount: Prisma.Decimal;
  method: string;
  reference: string | null;
  paymentDate: Date;
  registeredById: string;
  receiptNumber: string;
  receiptSentAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockAuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userId: string;
  timestamp: Date;
  details: unknown;
  condominiumId: string;
};

type MockReceiptSequence = {
  id: string;
  condominiumId: string;
  year: number;
  lastNumber: number;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

function makeCharge(
  overrides: Partial<MockCharge> & { id: string },
): MockCharge {
  return {
    condominiumId: "condo-1",
    quotaId: "quota-1",
    unitId: "unit-1",
    amount: new Prisma.Decimal("100.00"),
    status: "PENDING",
    paidAmount: new Prisma.Decimal("0.00"),
    paidAt: null,
    dueDate: BASE_DATE,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function toAllocation(charge: MockCharge): ChargeForAllocation {
  return {
    id: charge.id,
    amount: charge.amount,
    paidAmount: charge.paidAmount,
    status: charge.status as ChargeForAllocation["status"],
    dueDate: charge.dueDate,
  };
}

// ---------------------------------------------------------------------------
// Serializer test fixtures — real PaymentWithDetails / PaymentWithCharge
// shapes with real Prisma.Decimal instances, so serializer tests exercise
// the actual Decimal → number conversion path without casting around types.
// ---------------------------------------------------------------------------

function makeUser(
  overrides: Partial<PaymentWithDetails["registeredBy"]> = {},
): PaymentWithDetails["registeredBy"] {
  return {
    id: "user-1",
    condominiumId: "condo-1",
    email: "user@example.com",
    emailVerified: null,
    name: "Test User",
    phone: null,
    nif: null,
    role: "ADMIN",
    locale: "pt",
    isActive: true,
    lastLoginAt: null,
    invitedAt: null,
    invitedBy: null,
    tenantUnitId: null,
    overdueReminderOptOut: false,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makePaymentWithDetails(
  overrides: Partial<Omit<PaymentWithDetails, "charge" | "unit">> & {
    charge?: Partial<
      Omit<PaymentWithDetails["charge"], "quota"> & {
        quota: PaymentWithDetails["charge"]["quota"];
      }
    >;
    unit?: Partial<PaymentWithDetails["unit"]>;
  } = {},
): PaymentWithDetails {
  const { charge, unit, ...rest } = overrides;
  return {
    id: "payment-1",
    condominiumId: "condo-1",
    chargeId: "charge-1",
    unitId: "unit-1",
    amount: new Prisma.Decimal("900"),
    method: "TRANSFER",
    reference: null,
    paymentDate: BASE_DATE,
    registeredById: "user-1",
    receiptNumber: "REC-2026-001",
    receiptSentAt: null,
    notes: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...rest,
    charge: {
      id: "charge-1",
      condominiumId: "condo-1",
      quotaId: "quota-1",
      unitId: "unit-1",
      amount: new Prisma.Decimal("900"),
      status: "PAID",
      paidAmount: new Prisma.Decimal("900"),
      paidAt: BASE_DATE,
      dueDate: BASE_DATE,
      kind: "BUDGET",
      parentChargeId: null,
      lastReminderSentAt: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      quota: {
        id: "quota-1",
        condominiumId: "condo-1",
        type: "ORDINARY",
        description: "Monthly fee",
        totalAmount: new Prisma.Decimal("900"),
        distributionMethod: "BY_PERMILAGE",
        periodStart: BASE_DATE,
        periodEnd: BASE_DATE,
        dueDate: BASE_DATE,
        status: "ACTIVE",
        budgetId: null,
        parentQuotaId: null,
        penaltyEnabled: false,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
      ...charge,
    },
    unit: {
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
      ...unit,
    },
    registeredBy: makeUser(),
  };
}

function makePaymentWithCharge(
  overrides: Partial<Omit<PaymentWithCharge, "charge">> & {
    charge?: Partial<PaymentWithCharge["charge"]>;
  } = {},
): PaymentWithCharge {
  const { charge, ...rest } = overrides;
  return {
    id: "payment-1",
    condominiumId: "condo-1",
    chargeId: "charge-1",
    unitId: "unit-1",
    amount: new Prisma.Decimal("900"),
    method: "TRANSFER",
    reference: null,
    paymentDate: BASE_DATE,
    registeredById: "user-1",
    receiptNumber: "REC-2026-001",
    receiptSentAt: null,
    notes: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...rest,
    charge: {
      id: "charge-1",
      condominiumId: "condo-1",
      quotaId: "quota-1",
      unitId: "unit-1",
      amount: new Prisma.Decimal("900"),
      status: "PAID",
      paidAmount: new Prisma.Decimal("900"),
      paidAt: BASE_DATE,
      dueDate: BASE_DATE,
      kind: "BUDGET",
      parentChargeId: null,
      parentCharge: null,
      lastReminderSentAt: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
      quota: {
        id: "quota-1",
        condominiumId: "condo-1",
        type: "ORDINARY",
        description: "Monthly fee",
        totalAmount: new Prisma.Decimal("900"),
        distributionMethod: "BY_PERMILAGE",
        periodStart: BASE_DATE,
        periodEnd: BASE_DATE,
        dueDate: BASE_DATE,
        status: "ACTIVE",
        budgetId: null,
        parentQuotaId: null,
        penaltyEnabled: false,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
      ...charge,
    },
  };
}

// ---------------------------------------------------------------------------
// In-memory Prisma mock for payment service
// ---------------------------------------------------------------------------

function buildPrismaMock(
  initialCharges: MockCharge[] = [],
  initialReceiptSequences: MockReceiptSequence[] = [],
) {
  const charges = [...initialCharges];
  const receiptSequences = [...initialReceiptSequences];
  const payments: MockPayment[] = [];
  const auditLogs: MockAuditLog[] = [];
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  type InExpr = { in: string[] };
  type WhereInput = Record<string, string | InExpr | unknown>;

  function matchesWhere(
    record: Record<string, unknown>,
    where: WhereInput,
  ): boolean {
    for (const [key, val] of Object.entries(where)) {
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        const ops = val as Record<string, unknown>;
        if ("in" in ops) {
          const arr = ops["in"] as unknown[];
          if (!arr.includes(record[key])) return false;
          continue;
        }
      }
      if (record[key] !== val) return false;
    }
    return true;
  }

  // Simulate raw SQL for ReceiptSequence.
  // INSERT INTO is checked FIRST because the INSERT's ON CONFLICT DO UPDATE
  // clause also contains "UPDATE", which would wrongly match the UPDATE-only branch.
  async function queryRaw(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<unknown[]> {
    const sql = strings.join("?");
    if (sql.includes("INSERT INTO") && sql.includes("ReceiptSequence")) {
      const condominiumId = values[0] as string;
      const year = values[1] as number;
      const existing = receiptSequences.find(
        (rs) => rs.condominiumId === condominiumId && rs.year === year,
      );
      if (existing) {
        // ON CONFLICT DO UPDATE
        existing.lastNumber += 1;
        return [{ lastNumber: existing.lastNumber }];
      } else {
        const newSeq: MockReceiptSequence = {
          id: nextId("seq"),
          condominiumId,
          year,
          lastNumber: 1,
        };
        receiptSequences.push(newSeq);
        return [{ lastNumber: 1 }];
      }
    }
    if (sql.includes("UPDATE") && sql.includes("ReceiptSequence")) {
      const condominiumId = values[0] as string;
      const year = values[1] as number;
      const existing = receiptSequences.find(
        (rs) => rs.condominiumId === condominiumId && rs.year === year,
      );
      if (existing) {
        existing.lastNumber += 1;
        return [{ lastNumber: existing.lastNumber }];
      }
      return []; // no row → triggers INSERT path
    }
    return [];
  }

  const chargeDelegate = {
    findMany: async ({
      where = {},
      orderBy: _ob,
    }: Record<string, unknown> = {}) => {
      return charges.filter((c) =>
        matchesWhere(
          c as unknown as Record<string, unknown>,
          where as WhereInput,
        ),
      );
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = charges.findIndex((c) => c.id === w["id"]);
      if (idx === -1) throw new Error(`Charge not found: ${w["id"]}`);
      const d = data as Record<string, unknown>;
      const updated = { ...charges[idx]! };
      if (d["paidAmount"] !== undefined)
        updated.paidAmount = d["paidAmount"] as Prisma.Decimal;
      if (d["status"] !== undefined) updated.status = d["status"] as string;
      if (d["paidAt"] !== undefined)
        updated.paidAt = d["paidAt"] as Date | null;
      updated.updatedAt = new Date();
      charges[idx] = updated;
      return updated;
    },
  };

  const paymentDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const payment: MockPayment = {
        id: nextId("payment"),
        condominiumId: d["condominiumId"] as string,
        chargeId: d["chargeId"] as string,
        unitId: d["unitId"] as string,
        amount: d["amount"] as Prisma.Decimal,
        method: d["method"] as string,
        reference: (d["reference"] as string | null) ?? null,
        paymentDate: d["paymentDate"] as Date,
        registeredById: d["registeredById"] as string,
        receiptNumber: d["receiptNumber"] as string,
        receiptSentAt: null,
        notes: (d["notes"] as string | null) ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      payments.push(payment);
      return payment;
    },
  };

  const auditLogDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const log: MockAuditLog = {
        id: nextId("audit"),
        action: d["action"] as string,
        entityType: d["entityType"] as string,
        entityId: d["entityId"] as string,
        userId: d["userId"] as string,
        timestamp: new Date(),
        details: d["details"],
        condominiumId: d["condominiumId"] as string,
      };
      auditLogs.push(log);
      return log;
    },
  };

  const mock = {
    charge: chargeDelegate,
    payment: paymentDelegate,
    auditLog: auditLogDelegate,
    $queryRaw: queryRaw as unknown as PrismaClient["$queryRaw"],
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      // Use the same mock as the transaction context
      return fn(mock);
    },
    // Expose internals for assertions
    _payments: () => payments,
    _auditLogs: () => auditLogs,
    _charges: () => charges,
    _receiptSequences: () => receiptSequences,
  };

  return mock as unknown as PrismaClient & {
    _payments: () => MockPayment[];
    _auditLogs: () => MockAuditLog[];
    _charges: () => MockCharge[];
    _receiptSequences: () => MockReceiptSequence[];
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
// Tests: allocatePayment (pure function)
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning payment.service tests...\n");

  // ── allocatePayment ──────────────────────────────────────────────────────

  await test("allocatePayment: exact match — amount equals single charge", async () => {
    const charge = toAllocation(
      makeCharge({ id: "c1", amount: new Prisma.Decimal("100.00") }),
    );
    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("100.00"),
      [charge],
    );

    assert(
      allocations.length === 1,
      `expected 1 allocation, got ${allocations.length}`,
    );
    assert(allocations[0]!.chargeId === "c1", "should allocate to c1");
    assert(
      allocations[0]!.allocated.equals(new Prisma.Decimal("100.00")),
      "should allocate full 100",
    );
    assert(allocations[0]!.newStatus === "PAID", "status should be PAID");
    assert(
      overpayment.equals(new Prisma.Decimal("0")),
      "overpayment should be 0",
    );
  });

  await test("allocatePayment: partial payment — amount less than first charge", async () => {
    const charge = toAllocation(
      makeCharge({ id: "c1", amount: new Prisma.Decimal("100.00") }),
    );
    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("40.00"),
      [charge],
    );

    assert(
      allocations.length === 1,
      `expected 1 allocation, got ${allocations.length}`,
    );
    assert(
      allocations[0]!.allocated.equals(new Prisma.Decimal("40.00")),
      "should allocate 40",
    );
    assert(allocations[0]!.newStatus === "PARTIAL", "status should be PARTIAL");
    assert(
      overpayment.equals(new Prisma.Decimal("0")),
      "overpayment should be 0",
    );
  });

  await test("allocatePayment: FIFO — covers first charge fully, second partially", async () => {
    const c1 = toAllocation(
      makeCharge({
        id: "c1",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-01-01"),
      }),
    );
    const c2 = toAllocation(
      makeCharge({
        id: "c2",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-02-01"),
      }),
    );

    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("150.00"),
      [c1, c2],
    );

    assert(
      allocations.length === 2,
      `expected 2 allocations, got ${allocations.length}`,
    );
    const a1 = allocations.find((a) => a.chargeId === "c1")!;
    const a2 = allocations.find((a) => a.chargeId === "c2")!;
    assert(
      a1.allocated.equals(new Prisma.Decimal("100.00")),
      "c1 should get 100",
    );
    assert(a1.newStatus === "PAID", "c1 should be PAID");
    assert(
      a2.allocated.equals(new Prisma.Decimal("50.00")),
      "c2 should get 50",
    );
    assert(a2.newStatus === "PARTIAL", "c2 should be PARTIAL");
    assert(overpayment.equals(new Prisma.Decimal("0")), "no overpayment");
  });

  await test("allocatePayment: overpayment — amount exceeds all charges", async () => {
    const c1 = toAllocation(
      makeCharge({
        id: "c1",
        amount: new Prisma.Decimal("50.00"),
        dueDate: new Date("2026-01-01"),
      }),
    );
    const c2 = toAllocation(
      makeCharge({
        id: "c2",
        amount: new Prisma.Decimal("50.00"),
        dueDate: new Date("2026-02-01"),
      }),
    );

    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("200.00"),
      [c1, c2],
    );

    assert(
      allocations.length === 2,
      `expected 2 allocations, got ${allocations.length}`,
    );
    assert(
      overpayment.equals(new Prisma.Decimal("100.00")),
      `overpayment should be 100, got ${overpayment}`,
    );
    for (const a of allocations) {
      assert(a.newStatus === "PAID", `each charge should be PAID`);
    }
  });

  await test("allocatePayment: zero amount returns empty allocations", async () => {
    const charge = toAllocation(makeCharge({ id: "c1" }));
    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("0"),
      [charge],
    );

    assert(
      allocations.length === 0,
      "should produce no allocations for zero amount",
    );
    assert(
      overpayment.equals(new Prisma.Decimal("0")),
      "overpayment should be 0",
    );
  });

  await test("allocatePayment: skips already-paid charges", async () => {
    const paid = toAllocation(
      makeCharge({
        id: "c1",
        amount: new Prisma.Decimal("100.00"),
        paidAmount: new Prisma.Decimal("100.00"),
        status: "PAID",
        dueDate: new Date("2026-01-01"),
      }),
    );
    const pending = toAllocation(
      makeCharge({
        id: "c2",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-02-01"),
      }),
    );

    const { allocations } = allocatePayment(new Prisma.Decimal("50.00"), [
      paid,
      pending,
    ]);

    assert(
      allocations.length === 1,
      `expected 1 allocation, got ${allocations.length}`,
    );
    assert(
      allocations[0]!.chargeId === "c2",
      "should allocate to unpaid charge",
    );
  });

  await test("allocatePayment: partial charge gets correct FIFO ordering by dueDate", async () => {
    // Provide charges in reverse order to test FIFO sort
    const newer = toAllocation(
      makeCharge({
        id: "c-newer",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-03-01"),
      }),
    );
    const older = toAllocation(
      makeCharge({
        id: "c-older",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-01-01"),
      }),
    );

    const { allocations } = allocatePayment(new Prisma.Decimal("80.00"), [
      newer,
      older,
    ]);

    assert(
      allocations.length === 1,
      `expected 1 allocation, got ${allocations.length}`,
    );
    assert(
      allocations[0]!.chargeId === "c-older",
      "FIFO should apply to oldest charge first",
    );
  });

  // ── Receipt number format ────────────────────────────────────────────────

  await test("receipt number: format is REC-YYYY-NNNN", async () => {
    const charges = [
      makeCharge({ id: "c1", condominiumId: "condo-1", unitId: "unit-1" }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      /^REC-\d{4}-\d{4}$/.test(result.receiptNumber),
      `receipt number format invalid: ${result.receiptNumber}`,
    );
    assert(
      result.receiptNumber.startsWith("REC-2026-"),
      `receipt should include year 2026: ${result.receiptNumber}`,
    );
    assert(
      result.receiptNumber === "REC-2026-0001",
      `first receipt should be 0001, got ${result.receiptNumber}`,
    );
  });

  await test("receipt number: sequential increment", async () => {
    const chargesData = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("50.00"),
      }),
      makeCharge({
        id: "c2",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("50.00"),
        dueDate: new Date("2026-02-01"),
      }),
    ];
    const prisma = buildPrismaMock(chargesData);

    const result1 = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 50,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    const result2 = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 50,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c2"],
    });

    assert(
      result1.receiptNumber === "REC-2026-0001",
      `first should be 0001, got ${result1.receiptNumber}`,
    );
    assert(
      result2.receiptNumber === "REC-2026-0002",
      `second should be 0002, got ${result2.receiptNumber}`,
    );
  });

  // ── registerPayment ──────────────────────────────────────────────────────

  await test("registerPayment: happy path — payment created, charge updated, audit logged", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      result.paymentIds.length === 1,
      `expected 1 payment, got ${result.paymentIds.length}`,
    );
    assert(result.receiptNumber.length > 0, "receiptNumber should be set");
    assert(
      result.overpaymentAmount.equals(new Prisma.Decimal("0")),
      "no overpayment expected",
    );

    const storedPayments = prisma._payments();
    assert(storedPayments.length === 1, "should have 1 payment in store");
    assert(
      storedPayments[0]!.receiptNumber === result.receiptNumber,
      "payment should have correct receipt number",
    );

    const updatedCharges = prisma._charges();
    assert(updatedCharges[0]!.status === "PAID", "charge should be PAID");
    assert(
      updatedCharges[0]!.paidAmount.equals(new Prisma.Decimal("100.00")),
      "charge paidAmount should be 100",
    );

    const auditLogs = prisma._auditLogs();
    assert(auditLogs.length === 1, "should have 1 audit log");
    assert(
      auditLogs[0]!.action === "PAYMENT_REGISTERED",
      "audit action should be PAYMENT_REGISTERED",
    );
  });

  await test("registerPayment: partial payment — charge status becomes PARTIAL", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("200.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 80,
      method: "CASH",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    const updatedCharges = prisma._charges();
    assert(
      updatedCharges[0]!.status === "PARTIAL",
      `expected PARTIAL, got ${updatedCharges[0]!.status}`,
    );
    assert(
      updatedCharges[0]!.paidAmount.equals(new Prisma.Decimal("80.00")),
      `expected paidAmount 80, got ${updatedCharges[0]!.paidAmount}`,
    );
  });

  await test("registerPayment: overpayment — allocated only to charge amount, remainder in result", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("50.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 120,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      result.overpaymentAmount.equals(new Prisma.Decimal("70.00")),
      `expected overpayment 70, got ${result.overpaymentAmount}`,
    );
    const updatedCharges = prisma._charges();
    assert(updatedCharges[0]!.status === "PAID", "charge should be PAID");
    assert(
      updatedCharges[0]!.paidAmount.equals(new Prisma.Decimal("50.00")),
      "paidAmount should be capped at 50",
    );
  });

  await test("registerPayment: multi-charge allocation creates one payment per charge", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-01-01"),
      }),
      makeCharge({
        id: "c2",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-02-01"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 200,
      method: "MBWAY",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1", "c2"],
    });

    assert(
      result.paymentIds.length === 2,
      `expected 2 payments, got ${result.paymentIds.length}`,
    );
    const storedPayments = prisma._payments();
    assert(storedPayments.length === 2, "should have 2 payments in store");
    // Both payments share the same receipt number
    const receiptNumbers = new Set(storedPayments.map((p) => p.receiptNumber));
    assert(
      receiptNumbers.size === 1,
      "all payments should share the same receipt number",
    );
  });

  await test("registerPayment: throws when no charges match", async () => {
    const prisma = buildPrismaMock([]);

    let threw = false;
    try {
      await registerPayment(prisma, {
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: 100,
        method: "TRANSFER",
        paymentDate: new Date("2026-04-11"),
        registeredById: "user-1",
        chargeIds: ["nonexistent"],
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when no matching charges are found");
  });

  await test("registerPayment: isCreditPayment is false for regular payment methods", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "TRANSFER",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      result.isCreditPayment === false,
      "isCreditPayment should be false for TRANSFER method",
    );
  });

  await test("registerPayment: CREDIT method — isCreditPayment is true", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "CREDIT",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      result.isCreditPayment === true,
      "isCreditPayment should be true for CREDIT method",
    );
  });

  await test("registerPayment: CREDIT method — receipt number uses CRED- prefix", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    const result = await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "CREDIT",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    assert(
      result.receiptNumber.startsWith("CRED-"),
      `CREDIT receipt should start with CRED-, got: ${result.receiptNumber}`,
    );
    assert(
      !/^REC-/.test(result.receiptNumber),
      "CREDIT receipt should not use REC- prefix",
    );
  });

  await test("registerPayment: CREDIT method — does not increment ReceiptSequence", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "CREDIT",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    const sequences = prisma._receiptSequences();
    assert(
      sequences.length === 0,
      "CREDIT payment should not create a ReceiptSequence row",
    );
  });

  await test("registerPayment: CREDIT method — audit action is CREDIT_APPLIED", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "CREDIT",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    const auditLogs = prisma._auditLogs();
    assert(auditLogs.length === 1, "should have 1 audit log");
    assert(
      auditLogs[0]!.action === "CREDIT_APPLIED",
      `expected CREDIT_APPLIED audit action, got: ${auditLogs[0]!.action}`,
    );
  });

  await test("registerPayment: CREDIT method — charge is still updated correctly", async () => {
    const charges = [
      makeCharge({
        id: "c1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("100.00"),
      }),
    ];
    const prisma = buildPrismaMock(charges);

    await registerPayment(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 100,
      method: "CREDIT",
      paymentDate: new Date("2026-04-11"),
      registeredById: "user-1",
      chargeIds: ["c1"],
    });

    const updatedCharges = prisma._charges();
    assert(
      updatedCharges[0]!.status === "PAID",
      "charge should be PAID after CREDIT payment",
    );
    assert(
      updatedCharges[0]!.paidAmount.equals(new Prisma.Decimal("100.00")),
      "charge paidAmount should be 100 after CREDIT payment",
    );
  });

  // ── getPayments: owner name search ──────────────────────────────────────

  await test("getPayments: search filter includes owner name OR condition", async () => {
    let capturedWhere: unknown = null;

    const mockPrisma = {
      payment: {
        findMany: ({ where }: Record<string, unknown>) => {
          capturedWhere = where;
          return Promise.resolve([]);
        },
        count: () => Promise.resolve(0),
      },
      $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    } as unknown as PrismaClient;

    const { getPayments } = await import("../payment.service");
    await getPayments(mockPrisma, "condo-1", { search: "João" });

    assert(capturedWhere !== null, "where clause should be captured");
    const w = capturedWhere as Record<string, unknown>;
    const or = w["OR"] as Array<Record<string, unknown>>;
    assert(Array.isArray(or), "OR array should exist when search is provided");
    assert(
      or.length === 4,
      `OR array should have 4 conditions, got ${or.length}`,
    );

    const hasOwnerNameFilter = or.some((condition) => {
      const unit = condition["unit"] as Record<string, unknown> | undefined;
      const owner = unit?.["currentOwner"] as
        | Record<string, unknown>
        | undefined;
      const name = owner?.["name"] as Record<string, unknown> | undefined;
      return name?.["contains"] === "João";
    });
    assert(
      hasOwnerNameFilter,
      "OR array should include owner name search condition",
    );
  });

  // ── allocatePayment: kind-agnostic allocation ────────────────────────────

  await test("allocatePayment: kind-agnostic — allocates PENALTY and ADJUSTMENT charges same as BUDGET", async () => {
    // ChargeForAllocation has no kind field — allocatePayment is purely amount/status/dueDate-based
    const penalty = toAllocation(
      makeCharge({
        id: "penalty-1",
        amount: new Prisma.Decimal("20.00"),
        dueDate: new Date("2026-01-01"),
      }),
    );
    const adjustment = toAllocation(
      makeCharge({
        id: "adjustment-1",
        amount: new Prisma.Decimal("50.00"),
        dueDate: new Date("2026-02-01"),
      }),
    );

    const { allocations, overpayment } = allocatePayment(
      new Prisma.Decimal("70.00"),
      [penalty, adjustment],
    );

    assert(
      allocations.length === 2,
      `expected 2 allocations, got ${allocations.length}`,
    );
    const penaltyAlloc = allocations.find((a) => a.chargeId === "penalty-1")!;
    const adjustAlloc = allocations.find((a) => a.chargeId === "adjustment-1")!;
    assert(
      penaltyAlloc.allocated.equals(new Prisma.Decimal("20.00")),
      "PENALTY charge should get full 20",
    );
    assert(penaltyAlloc.newStatus === "PAID", "PENALTY charge should be PAID");
    assert(
      adjustAlloc.allocated.equals(new Prisma.Decimal("50.00")),
      "ADJUSTMENT charge should get full 50",
    );
    assert(
      adjustAlloc.newStatus === "PAID",
      "ADJUSTMENT charge should be PAID",
    );
    assert(
      overpayment.equals(new Prisma.Decimal("0")),
      "no overpayment expected",
    );
  });

  await test("allocatePayment: PENALTY charge FIFO ordering by dueDate", async () => {
    const budget = toAllocation(
      makeCharge({
        id: "budget-1",
        amount: new Prisma.Decimal("100.00"),
        dueDate: new Date("2026-02-01"),
      }),
    );
    const penalty = toAllocation(
      makeCharge({
        id: "penalty-1",
        amount: new Prisma.Decimal("10.00"),
        dueDate: new Date("2026-01-01"), // older due date → gets paid first
      }),
    );

    const { allocations } = allocatePayment(new Prisma.Decimal("10.00"), [
      budget,
      penalty,
    ]);

    assert(
      allocations.length === 1,
      `expected 1 allocation (FIFO), got ${allocations.length}`,
    );
    assert(
      allocations[0]!.chargeId === "penalty-1",
      "older PENALTY charge should be paid first (FIFO)",
    );
  });

  // ── serializePaymentWithDetails (Decimal → number conversion) ────────────

  await test("serializePaymentWithDetails converts payment, charge, quota and unit Decimal fields to numbers", async () => {
    const payment = makePaymentWithDetails();
    const serialized = serializePaymentWithDetails(payment);

    assert(
      typeof serialized.amount === "number",
      "payment amount should be a number",
    );
    assert(
      serialized.amount === 900,
      `expected payment amount 900, got ${serialized.amount}`,
    );
    assert(
      typeof serialized.charge.amount === "number",
      "charge amount should be a number",
    );
    assert(
      typeof serialized.charge.paidAmount === "number",
      "charge paidAmount should be a number",
    );
    const quota = serialized.charge.quota;
    assert(quota !== null, "charge.quota should not be null");
    assert(
      typeof quota.totalAmount === "number",
      "charge.quota.totalAmount should be a number",
    );
    assert(
      quota.totalAmount === 900,
      `expected quota totalAmount 900, got ${quota.totalAmount}`,
    );
    assert(
      typeof serialized.unit.permilage === "number",
      "unit permilage should be a number",
    );
    assert(
      serialized.unit.permilage === 100.5,
      `expected unit permilage 100.5, got ${serialized.unit.permilage}`,
    );
    assert(
      serialized.unit.area === 80.25,
      `expected unit area 80.25, got ${serialized.unit.area}`,
    );
  });

  await test("serializePaymentWithDetails preserves a null charge.quota and null unit.area", async () => {
    const payment = makePaymentWithDetails({
      charge: { quotaId: null, quota: null, kind: "PENALTY" },
      unit: { area: null },
    });
    const serialized = serializePaymentWithDetails(payment);

    assert(
      serialized.charge.quota === null,
      "null charge.quota should remain null",
    );
    assert(serialized.unit.area === null, "null unit area should remain null");
  });

  // ── serializePaymentWithCharge (Decimal → number conversion) ─────────────

  await test("serializePaymentWithCharge converts payment, charge and quota Decimal fields to numbers", async () => {
    const payment = makePaymentWithCharge();
    const serialized = serializePaymentWithCharge(payment);

    assert(
      serialized.amount === 900,
      `expected payment amount 900, got ${serialized.amount}`,
    );
    assert(
      serialized.charge.amount === 900,
      `expected charge amount 900, got ${serialized.charge.amount}`,
    );
    assert(
      serialized.charge.paidAmount === 900,
      `expected charge paidAmount 900, got ${serialized.charge.paidAmount}`,
    );
    assert(
      serialized.charge.quota !== null &&
        serialized.charge.quota.totalAmount === 900,
      `expected quota totalAmount 900, got ${serialized.charge.quota?.totalAmount}`,
    );
  });

  await test("serializePaymentWithCharge preserves a null charge.quota (quota-less penalty/adjustment charges)", async () => {
    const payment = makePaymentWithCharge({
      charge: { quotaId: null, quota: null, kind: "PENALTY" },
    });
    const serialized = serializePaymentWithCharge(payment);

    assert(
      serialized.charge.quota === null,
      "null charge.quota should remain null",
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
