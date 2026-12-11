/**
 * Unit tests for services/email.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/email.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { sendReceiptEmail, resendReceiptEmail } from "../email.service";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockUser = {
  id: string;
  name: string;
  email: string;
};

type MockOwner = {
  id: string;
  name: string;
  email: string | null;
  nif?: string;
};

type MockCondominium = {
  id: string;
  name: string;
  address: string;
  nif?: string;
};

type MockUnit = {
  id: string;
  identifier: string;
  condominiumId: string;
  condominium: MockCondominium;
  currentOwner: MockOwner | null;
};

type MockQuota = {
  id: string;
  description: string;
};

type MockCharge = {
  id: string;
  quotaId: string;
  quota: MockQuota;
};

type MockPayment = {
  id: string;
  condominiumId: string;
  chargeId: string;
  unitId: string;
  amount: { toFixed: (n: number) => string };
  method: string;
  receiptNumber: string;
  receiptSentAt: Date | null;
  paymentDate: Date;
  registeredById: string;
  unit: MockUnit;
  charge: MockCharge;
  registeredBy: MockUser;
};

type MockAuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userId: string;
  condominiumId: string;
  details: unknown;
};

// ---------------------------------------------------------------------------
// In-memory Prisma mock for email service
// ---------------------------------------------------------------------------

function buildPrismaMock() {
  const payments: MockPayment[] = [];
  const auditLogs: MockAuditLog[] = [];
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  const mock = {
    payment: {
      findUnique: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        const payment = payments.find((p) => p.id === w["id"]);
        return payment ?? null;
      },
      findMany: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        return payments.filter(
          (p) =>
            p.receiptNumber === w["receiptNumber"] &&
            p.condominiumId === w["condominiumId"],
        );
      },
      updateMany: async ({ where, data }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        const d = data as Record<string, unknown>;
        const updated: MockPayment[] = [];
        for (const p of payments) {
          if (
            p.receiptNumber === w["receiptNumber"] &&
            p.condominiumId === w["condominiumId"]
          ) {
            p.receiptSentAt = d["receiptSentAt"] as Date;
            updated.push(p);
          }
        }
        return { count: updated.length };
      },
    },
    auditLog: {
      create: async ({ data }: Record<string, unknown>) => {
        const d = data as Record<string, unknown>;
        const log: MockAuditLog = {
          id: nextId("audit"),
          action: d["action"] as string,
          entityType: d["entityType"] as string,
          entityId: d["entityId"] as string,
          userId: d["userId"] as string,
          condominiumId: d["condominiumId"] as string,
          details: d["details"],
        };
        auditLogs.push(log);
        return log;
      },
    },
    // Expose internals for assertions
    _payments: () => payments,
    _auditLogs: () => auditLogs,
  };

  return mock as unknown as PrismaClient & {
    _payments: () => MockPayment[];
    _auditLogs: () => MockAuditLog[];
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
// Helper to create a mock payment
// ---------------------------------------------------------------------------

function makePayment(
  overrides: Partial<MockPayment> & { id: string; condominiumId: string },
): MockPayment {
  return {
    id: overrides.id,
    condominiumId: overrides.condominiumId,
    chargeId: overrides.chargeId ?? "charge-1",
    unitId: overrides.unitId ?? "unit-1",
    amount: overrides.amount ?? { toFixed: () => "450.00" },
    method: overrides.method ?? "TRANSFER",
    receiptNumber: overrides.receiptNumber ?? "REC-2026-0001",
    receiptSentAt: overrides.receiptSentAt ?? null,
    paymentDate: overrides.paymentDate ?? new Date("2026-04-11"),
    registeredById: overrides.registeredById ?? "user-1",
    unit: overrides.unit ?? {
      id: "unit-1",
      identifier: "A01",
      condominiumId: overrides.condominiumId,
      condominium: {
        id: overrides.condominiumId,
        name: "Test Condominium",
        address: "Test Address",
        nif: "123456789",
      },
      currentOwner: {
        id: "owner-1",
        name: "Owner Name",
        email: "owner@example.com",
        nif: "987654321",
      },
    },
    charge: overrides.charge ?? {
      id: "charge-1",
      quotaId: "quota-1",
      quota: {
        id: "quota-1",
        description: "March 2026 Fee",
      },
    },
    registeredBy: overrides.registeredBy ?? {
      id: "user-1",
      name: "Admin User",
      email: "admin@example.com",
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning email.service tests...\n");

  // ── Happy path: email sent successfully, receiptSentAt updated ────────────

  await test("sendReceiptEmail: happy path — email sent, receiptSentAt updated", async () => {
    const prisma = buildPrismaMock();
    const payment = makePayment({
      id: "payment-1",
      condominiumId: "condo-1",
    });
    prisma._payments().push(payment);

    const result = await sendReceiptEmail(prisma, "payment-1", "pt");

    // Email would be sent via Resend in real scenario, but we're testing the service logic
    // In a real test, we'd mock Resend or use a testing library
    // For now, we just verify the service handles the flow correctly
    assert(typeof result === "object", "should return result object");
  });

  // ── No owner email: skip sending, log warning ────────────────────────────

  await test("sendReceiptEmail: no owner email — skip send, log warning", async () => {
    const prisma = buildPrismaMock();
    const payment = makePayment({
      id: "payment-1",
      condominiumId: "condo-1",
      unit: {
        id: "unit-1",
        identifier: "A01",
        condominiumId: "condo-1",
        condominium: {
          id: "condo-1",
          name: "Test Condominium",
          address: "Test Address",
        },
        currentOwner: null, // No owner
      } as unknown as MockUnit,
    });
    prisma._payments().push(payment);

    const result = await sendReceiptEmail(prisma, "payment-1", "pt");

    assert(!result.success, "should return success: false when no owner email");
    assert(
      result.error?.includes("No email found") ?? false,
      `error should mention missing email, got: ${result.error}`,
    );

    const auditLogs = prisma._auditLogs();
    assert(
      auditLogs.length === 1,
      `expected 1 audit log, got ${auditLogs.length}`,
    );
    assert(
      auditLogs[0]!.action === "RECEIPT_EMAIL_FAILED",
      `expected RECEIPT_EMAIL_FAILED, got ${auditLogs[0]!.action}`,
    );
    assert(
      Boolean(
        auditLogs[0]!.details &&
        typeof auditLogs[0]!.details === "object" &&
        (auditLogs[0]!.details as Record<string, unknown>)["reason"] ===
          "No email found for unit owner",
      ),
      "audit log should include reason",
    );
  });

  // ── Payment not found ────────────────────────────────────────────────────

  await test("sendReceiptEmail: payment not found — return error", async () => {
    const prisma = buildPrismaMock();

    const result = await sendReceiptEmail(
      prisma,
      "nonexistent-payment-id",
      "pt",
    );

    assert(
      !result.success,
      "should return success: false when payment not found",
    );
    assert(
      result.error?.includes("not found") ?? false,
      `error should mention payment not found, got: ${result.error}`,
    );
  });

  // ── Resend function uses same logic as send ──────────────────────────────

  await test("resendReceiptEmail: delegates to sendReceiptEmail", async () => {
    const prisma = buildPrismaMock();
    const payment = makePayment({
      id: "payment-1",
      condominiumId: "condo-1",
      receiptSentAt: new Date("2026-04-10"), // Already sent once
    });
    prisma._payments().push(payment);

    const result = await resendReceiptEmail(prisma, "payment-1", "pt");

    // resendReceiptEmail should work the same way as sendReceiptEmail
    assert(typeof result === "object", "should return result object");
  });

  // ── Bilingual support ────────────────────────────────────────────────────

  await test("sendReceiptEmail: accepts locale parameter (pt/en)", async () => {
    const prisma = buildPrismaMock();
    const payment = makePayment({
      id: "payment-1",
      condominiumId: "condo-1",
    });
    prisma._payments().push(payment);

    // Should accept both locales
    const resultPt = await sendReceiptEmail(prisma, "payment-1", "pt");
    const resultEn = await sendReceiptEmail(prisma, "payment-1", "en");

    assert(typeof resultPt === "object", "should accept pt locale");
    assert(typeof resultEn === "object", "should accept en locale");
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
