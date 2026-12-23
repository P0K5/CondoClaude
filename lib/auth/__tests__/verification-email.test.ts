/**
 * Unit tests for lib/auth/verification-email.ts
 *
 * This logic was extracted out of lib/auth.ts's sendVerificationRequest
 * specifically so it's testable: jest.setup.ts globally stubs `@/lib/auth`
 * for every other test file's convenience, which would make this decision
 * untestable if it stayed inline there as a closure.
 */

import type { PrismaClient } from "@prisma/client";
import { resolveVerificationEmailPlan } from "../verification-email";

function buildPrismaMock(overrides: {
  user?: Record<string, unknown> | null;
  condominium?: Record<string, unknown> | null;
}) {
  return {
    user: {
      findUnique: jest.fn().mockResolvedValue(overrides.user ?? null),
    },
    condominium: {
      findUnique: jest.fn().mockResolvedValue(overrides.condominium ?? null),
    },
  } as unknown as PrismaClient;
}

describe("resolveVerificationEmailPlan", () => {
  afterEach(() => {
    delete process.env.E2E_TESTING;
  });

  it("returns 'plain' for a returning user (lastLoginAt already set)", async () => {
    const prisma = buildPrismaMock({
      user: {
        id: "user-1",
        name: "João Silva",
        lastLoginAt: new Date("2026-01-01"),
        condominiumId: "condo-1",
        ownedUnits: [],
        tenantUnit: null,
      },
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "joao@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=abc&email=joao@example.com",
      86400,
    );

    expect(plan.kind).toBe("plain");
  });

  it("returns 'plain' when no user record is found", async () => {
    const prisma = buildPrismaMock({ user: null });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "unknown@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=abc&email=unknown@example.com",
      86400,
    );

    expect(plan.kind).toBe("plain");
  });

  it("returns 'welcome' with the unit/condominium data for a first-time user", async () => {
    const prisma = buildPrismaMock({
      user: {
        id: "user-2",
        name: "Maria Santos",
        lastLoginAt: null,
        condominiumId: "condo-1",
        ownedUnits: [{ identifier: "A01" }],
        tenantUnit: null,
      },
      condominium: { name: "Edifício Central", address: "Rua das Flores, 12" },
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "maria@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=xyz&email=maria@example.com",
      86400,
    );

    expect(plan.kind).toBe("welcome");
    if (plan.kind !== "welcome") throw new Error("unreachable");
    expect(plan.recipientId).toBe("user-2");
    expect(plan.condominiumId).toBe("condo-1");
    expect(plan.data.recipientName).toBe("Maria Santos");
    expect(plan.data.unitIdentifier).toBe("A01");
    expect(plan.data.condominiumName).toBe("Edifício Central");
    expect(plan.data.magicLinkUrl).toContain("token=xyz");
    expect(plan.data.expiresIn).toBe(24);
  });

  it("prefers tenantUnit over ownedUnits when both are present", async () => {
    const prisma = buildPrismaMock({
      user: {
        id: "user-3",
        name: "Ana Costa",
        lastLoginAt: null,
        condominiumId: "condo-1",
        ownedUnits: [{ identifier: "B02" }],
        tenantUnit: { identifier: "A01" },
      },
      condominium: { name: "Edifício Central", address: null },
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "ana@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=t&email=ana@example.com",
      86400,
    );

    expect(plan.kind).toBe("welcome");
    if (plan.kind !== "welcome") throw new Error("unreachable");
    expect(plan.data.unitIdentifier).toBe("A01");
  });

  it("falls back to '—' when the user has no unit assigned", async () => {
    const prisma = buildPrismaMock({
      user: {
        id: "user-4",
        name: "Pedro Alves",
        lastLoginAt: null,
        condominiumId: "condo-1",
        ownedUnits: [],
        tenantUnit: null,
      },
      condominium: { name: "Edifício Central", address: null },
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "pedro@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=t&email=pedro@example.com",
      86400,
    );

    expect(plan.kind).toBe("welcome");
    if (plan.kind !== "welcome") throw new Error("unreachable");
    expect(plan.data.unitIdentifier).toBe("—");
  });

  it("falls back to '—' (not an English word) when the condominium lookup finds nothing", async () => {
    const prisma = buildPrismaMock({
      user: {
        id: "user-6",
        name: "Sofia Martins",
        lastLoginAt: null,
        condominiumId: "condo-missing",
        ownedUnits: [],
        tenantUnit: null,
      },
      condominium: null,
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "sofia@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=t&email=sofia@example.com",
      86400,
    );

    expect(plan.kind).toBe("welcome");
    if (plan.kind !== "welcome") throw new Error("unreachable");
    expect(plan.data.condominiumName).toBe("—");
  });

  it("returns 'plain' for a first-time user during E2E runs, without looking up the condominium", async () => {
    // During E2E, every user — first-time or returning — resolves to
    // "plain" and falls through to sendMagicLinkEmail in lib/auth.ts,
    // which already has its own proven E2E_TESTING no-op guard. No
    // separate "don't send" mechanism needed here.
    process.env.E2E_TESTING = "true";
    const prisma = buildPrismaMock({
      user: {
        id: "user-5",
        name: "Rita Pereira",
        lastLoginAt: null,
        condominiumId: "condo-1",
        ownedUnits: [],
        tenantUnit: null,
      },
    });

    const plan = await resolveVerificationEmailPlan(
      prisma,
      "rita@example.com",
      "https://app.condogest.pt/api/auth/callback/email?token=t&email=rita@example.com",
      86400,
    );

    expect(plan.kind).toBe("plain");
    expect(prisma.condominium.findUnique).not.toHaveBeenCalled();
  });
});
