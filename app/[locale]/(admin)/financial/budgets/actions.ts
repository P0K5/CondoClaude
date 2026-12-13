"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth/session";
import {
  createBudgetDraft,
  updateBudgetDraft,
  deleteBudgetDraft,
  activateBudget,
  reviseBudget,
} from "@/services/budget.service";
import { calculateDistribution } from "@/services/quota.service";
import { Prisma } from "@prisma/client";
import type { DistributionMethod } from "@prisma/client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws if unauthorised.
 */
async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== "ADMIN") {
    throw new Error("Unauthorised: ADMIN role required.");
  }
  return session.user;
}

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

function toUserMessage(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002")
      return "A record with these details already exists.";
    if (err.code === "P2025") return "The requested record was not found.";
    return "A database error occurred. Please try again.";
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return "Invalid data submitted. Please check your inputs.";
  }
  return err instanceof Error ? err.message : "Unexpected error.";
}

// ---------------------------------------------------------------------------
// createBudgetDraftAction
// ---------------------------------------------------------------------------

const createBudgetDraftSchema = z.object({
  fiscalYear: z.coerce
    .number()
    .int()
    .min(2000, "Fiscal year must be 2000 or later")
    .max(2100, "Fiscal year must be 2100 or earlier"),
  ordinaryAnnualAmount: z.coerce
    .number()
    .positive("Annual amount must be greater than 0"),
  distributionMethod: z.enum(["BY_PERMILAGE", "EQUAL", "CUSTOM"]),
  installments: z.coerce.number().int().min(1).max(12).default(12),
  dueDayOfMonth: z.coerce
    .number()
    .int()
    .min(1, "Day must be between 1 and 31")
    .max(31, "Day must be between 1 and 31"),
  penaltyEnabled: z.boolean().default(false),
  reserveFundPercentage: z.coerce
    .number()
    .min(0, "Reserve fund percentage must be between 0 and 100")
    .max(100, "Reserve fund percentage must be between 0 and 100")
    .nullable()
    .optional(),
  notes: z.string().nullable().optional(),
});

export async function createBudgetDraftAction(
  formData: z.infer<typeof createBudgetDraftSchema>,
): Promise<ActionResult<{ budgetId: string }>> {
  try {
    const user = await requireAdmin();

    const parsed = createBudgetDraftSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const condominiumId = user.condominiumId;
    if (!condominiumId) {
      return {
        success: false,
        error: "No condominium associated with your account.",
      };
    }

    const budget = await createBudgetDraft(prisma, {
      condominiumId,
      fiscalYear: parsed.data.fiscalYear,
      ordinaryAnnualAmount: parsed.data.ordinaryAnnualAmount,
      distributionMethod: parsed.data.distributionMethod as DistributionMethod,
      installments: parsed.data.installments,
      dueDayOfMonth: parsed.data.dueDayOfMonth,
      penaltyEnabled: parsed.data.penaltyEnabled,
      reserveFundPercentage: parsed.data.reserveFundPercentage ?? null,
      notes: parsed.data.notes ?? null,
    });

    revalidatePath("/financial/budgets");
    return { success: true, data: { budgetId: budget.id } };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// calculateBudgetDistributionAction
// ---------------------------------------------------------------------------

export async function calculateBudgetDistributionAction(
  condominiumId: string,
  annualAmount: number,
  installments: number,
  reserveFundPercentage: number,
  method: "BY_PERMILAGE" | "EQUAL" | "CUSTOM",
): Promise<
  ActionResult<{
    distribution: Array<{
      unitId: string;
      identifier: string;
      annualShare: string;
      monthlyShare: string;
      rfMonthly: string;
    }>;
    inactiveCount: number;
  }>
> {
  try {
    await requireAdmin();

    // Fetch active units
    const activeUnits = await prisma.unit.findMany({
      where: { condominiumId, isActive: true },
      select: {
        id: true,
        identifier: true,
        permilage: true,
      },
      orderBy: { identifier: "asc" },
    });

    const totalUnits = await prisma.unit.count({ where: { condominiumId } });
    const inactiveCount = totalUnits - activeUnits.length;

    if (activeUnits.length === 0) {
      return {
        success: false,
        error: "No active units found in this condominium.",
      };
    }

    const annualAmountDecimal = new Prisma.Decimal(annualAmount);
    const monthlyAmountDecimal = annualAmountDecimal
      .div(new Prisma.Decimal(installments))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);

    const unitInputs: Array<{ id: string; permilage: Prisma.Decimal }> =
      activeUnits.map(
        (u: { id: string; identifier: string; permilage: Prisma.Decimal }) => ({
          id: u.id,
          permilage: new Prisma.Decimal(u.permilage.toString()),
        }),
      );

    // For CUSTOM method without custom amounts, seed from EQUAL
    const calculationMethod = method === "CUSTOM" ? "EQUAL" : method;

    // Calculate annual distribution
    const annualDistribution = calculateDistribution(
      annualAmountDecimal,
      calculationMethod,
      unitInputs,
    );

    // Calculate monthly distribution from monthly amount
    const monthlyDistribution = calculateDistribution(
      monthlyAmountDecimal,
      calculationMethod,
      unitInputs,
    );

    const rfPct = new Prisma.Decimal(reserveFundPercentage).div(100);

    const distribution = annualDistribution.map((row, i) => {
      const monthlyRow = monthlyDistribution[i]!;
      const rfMonthly = monthlyRow.amount
        .mul(rfPct)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
      const unit = activeUnits.find(
        (u: { id: string; identifier: string; permilage: Prisma.Decimal }) =>
          u.id === row.unitId,
      )!;

      return {
        unitId: row.unitId,
        identifier: unit.identifier,
        annualShare: row.amount.toFixed(2),
        monthlyShare: monthlyRow.amount.toFixed(2),
        rfMonthly: rfMonthly.toFixed(2),
      };
    });

    return { success: true, data: { distribution, inactiveCount } };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateBudgetDraftAction
// ---------------------------------------------------------------------------

const updateBudgetDraftSchema = z.object({
  ordinaryAnnualAmount: z.coerce
    .number()
    .positive("Annual amount must be greater than 0"),
  reserveFundPercentage: z.coerce
    .number()
    .min(0)
    .max(100)
    .nullable()
    .optional(),
  distributionMethod: z.enum(["BY_PERMILAGE", "EQUAL", "CUSTOM"]),
  installments: z.coerce.number().int().min(1).max(12),
  dueDayOfMonth: z.coerce.number().int().min(1).max(31),
  effectiveFromMonth: z.coerce.number().int().min(1).max(12).optional(),
  penaltyEnabled: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});

export async function updateBudgetDraftAction(
  id: string,
  formData: z.infer<typeof updateBudgetDraftSchema>,
): Promise<ActionResult<{ budgetId: string }>> {
  try {
    await requireAdmin();

    const parsed = updateBudgetDraftSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const budget = await updateBudgetDraft(prisma, id, {
      ordinaryAnnualAmount: parsed.data.ordinaryAnnualAmount,
      reserveFundPercentage: parsed.data.reserveFundPercentage ?? null,
      distributionMethod: parsed.data.distributionMethod as DistributionMethod,
      installments: parsed.data.installments,
      dueDayOfMonth: parsed.data.dueDayOfMonth,
      effectiveFromMonth: parsed.data.effectiveFromMonth,
      penaltyEnabled: parsed.data.penaltyEnabled,
      notes: parsed.data.notes,
    });

    revalidatePath("/financial/budgets");
    revalidatePath(`/financial/budgets/${id}`);
    return { success: true, data: { budgetId: budget.id } };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteBudgetDraftAction
// ---------------------------------------------------------------------------

export async function deleteBudgetDraftAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteBudgetDraft(prisma, id);
    revalidatePath("/financial/budgets");
    // No server-side redirect: redirect() works by throwing, and the catch
    // below would turn it into { success: false }. The client navigates
    // back to the list on success (budget-detail-client handleDelete).
    return { success: true, data: undefined };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// activateBudgetAction
// ---------------------------------------------------------------------------

export async function activateBudgetAction(
  id: string,
): Promise<ActionResult<{ quotasCreated: number; chargesCreated: number }>> {
  try {
    const user = await requireAdmin();
    const result = await activateBudget(prisma, id, user.id);
    revalidatePath("/financial/budgets");
    revalidatePath(`/financial/budgets/${id}`);
    return {
      success: true,
      data: {
        quotasCreated: result.quotasCreated,
        chargesCreated: result.chargesCreated,
      },
    };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// reviseBudgetAction
// ---------------------------------------------------------------------------

const reviseBudgetSchema = z.object({
  newOrdinaryAnnualAmount: z.coerce
    .number()
    .positive("Annual amount must be greater than 0"),
  effectiveFromMonth: z.coerce
    .number()
    .int()
    .min(1, "Effective month must be between 1 and 12")
    .max(12, "Effective month must be between 1 and 12"),
  reason: z.string().min(1, "Reason is required.").nullable().optional(),
});

export async function reviseBudgetAction(
  budgetId: string,
  formData: z.infer<typeof reviseBudgetSchema>,
): Promise<
  ActionResult<{
    newBudgetId: string;
    adjustmentChargesCreated: number;
    creditEntriesCreated: number;
    futureChargesRegenerated: number;
  }>
> {
  try {
    const user = await requireAdmin();

    const parsed = reviseBudgetSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const result = await reviseBudget(prisma, budgetId, parsed.data, user.id);

    revalidatePath("/financial/budgets");
    revalidatePath(`/financial/budgets/${budgetId}`);

    return {
      success: true,
      data: {
        newBudgetId: result.newBudget.id,
        adjustmentChargesCreated: result.adjustmentChargesCreated,
        creditEntriesCreated: result.creditEntriesCreated,
        futureChargesRegenerated: result.futureChargesRegenerated,
      },
    };
  } catch (err) {
    const message = toUserMessage(err);
    return { success: false, error: message };
  }
}
