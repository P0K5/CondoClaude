"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth/session";
import { quotaCreateSchema } from "@/types/schemas/quota";
import {
  createQuotaWithCharges,
  updateQuota,
  deleteQuota,
  getQuotas,
  getQuotaById,
  getReserveFundBalance,
  getSuggestedReserveFundContribution,
  calculateDistribution,
} from "@/services/quota.service";
import { getReserveFundStatus } from "@/services/reserve-fund.service";
import type { ReserveFundStatus } from "@/services/reserve-fund.service";
import type {
  QuotaFilter,
  PaginationParams,
  PaginatedQuotas,
  QuotaWithCharges,
  CustomDistributionEntry,
} from "@/services/quota.service";
import { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws a plain Error (shown as form error) if unauthorised.
 */
async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== "ADMIN") {
    throw new Error("Unauthorised: ADMIN role required.");
  }
  return session.user;
}

/** Shape of each unit fetched for distribution calculation (see the `select` below). */
type ActiveUnitForDistribution = Prisma.UnitGetPayload<{
  select: {
    id: true;
    identifier: true;
    permilage: true;
    currentOwner: { select: { name: true } };
  };
}>;

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// createQuotaAction
// ---------------------------------------------------------------------------

const createSchema = quotaCreateSchema.extend({
  customDistribution: z
    .array(
      z.object({
        unitId: z.string().uuid(),
        amount: z.number().positive().multipleOf(0.01),
      }),
    )
    .optional(),
});

export async function createQuotaAction(
  formData: z.infer<typeof createSchema>,
): Promise<ActionResult<{ quotaId: string }>> {
  try {
    await requireAdmin();

    const parsed = createSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const quota = await createQuotaWithCharges(prisma, {
      condominiumId: parsed.data.condominiumId,
      type: parsed.data.type,
      description: parsed.data.description,
      totalAmount: parsed.data.totalAmount,
      distributionMethod: parsed.data.distributionMethod,
      periodStart: parsed.data.periodStart,
      periodEnd: parsed.data.periodEnd,
      dueDate: parsed.data.dueDate,
      customDistribution: parsed.data.customDistribution,
    });

    revalidatePath("/financial/fees");
    return { success: true, data: { quotaId: quota.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// calculateDistributionAction
// ---------------------------------------------------------------------------

export async function calculateDistributionAction(
  condominiumId: string,
  totalAmount: number,
  method: "BY_PERMILAGE" | "EQUAL" | "CUSTOM",
  customDistribution?: CustomDistributionEntry[],
): Promise<
  ActionResult<{
    distribution: Array<{
      unitId: string;
      identifier: string;
      ownerName: string;
      permilage: string;
      amount: string;
      roundingAdjustment: string;
    }>;
    inactiveCount: number;
  }>
> {
  try {
    const user = await requireAdmin();

    console.log("[calculateDistribution] Starting calculation", {
      condominiumId,
      totalAmount,
      method,
      userId: user.id,
    });

    // Fetch all units (active + inactive) to compute inactive count
    const activeUnits = await prisma.unit.findMany({
      where: { condominiumId, isActive: true },
      select: {
        id: true,
        identifier: true,
        permilage: true,
        currentOwner: { select: { name: true } },
      },
      orderBy: { identifier: "asc" },
    });

    const totalUnits = await prisma.unit.count({ where: { condominiumId } });

    console.log("[calculateDistribution] Units found", {
      activeCount: activeUnits.length,
      totalCount: totalUnits,
    });

    if (activeUnits.length === 0) {
      return {
        success: false,
        error: "No active units found in this condominium.",
      };
    }

    const inactiveCount = totalUnits - activeUnits.length;
    const totalAmountDecimal = new Prisma.Decimal(totalAmount);

    const unitInputs: Array<{ id: string; permilage: Prisma.Decimal }> =
      activeUnits.map((u: ActiveUnitForDistribution) => ({
        id: u.id,
        permilage: new Prisma.Decimal(u.permilage.toString()),
      }));

    console.log("[calculateDistribution] Unit inputs prepared", {
      count: unitInputs.length,
      sample: unitInputs[0],
    });

    // For CUSTOM method without custom amounts, use EQUAL as the initial distribution
    // so the user can customize it
    const calculationMethod =
      method === "CUSTOM" && !customDistribution ? "EQUAL" : method;

    const result = calculateDistribution(
      totalAmountDecimal,
      calculationMethod,
      unitInputs,
      customDistribution,
    );

    if (!result || result.length === 0) {
      throw new Error("Distribution calculation returned no results.");
    }

    console.log("[calculateDistribution] Distribution calculated", {
      resultCount: result.length,
    });

    // Build a lookup map for unit info
    const unitMap = new Map<
      string,
      { identifier: string; ownerName: string; permilage: Prisma.Decimal }
    >();
    for (const u of activeUnits) {
      unitMap.set(u.id, {
        identifier: u.identifier,
        ownerName: u.currentOwner?.name ?? "—",
        permilage: u.permilage,
      });
    }

    // Map results back with unit info
    const distribution = result.map((d) => {
      const unit = unitMap.get(d.unitId)!;
      return {
        unitId: d.unitId,
        identifier: unit.identifier,
        ownerName: unit.ownerName,
        permilage: unit.permilage.toString(),
        amount: d.amount.toFixed(2),
        roundingAdjustment: d.roundingAdjustment.toFixed(2),
      };
    });

    console.log("[calculateDistribution] Success", {
      distributionCount: distribution.length,
    });
    return { success: true, data: { distribution, inactiveCount } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    console.error("[calculateDistribution] Error:", { message, error: err });
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateQuotaAction
// ---------------------------------------------------------------------------

const updateSchema = z.object({
  description: z.string().min(1, "Description is required").optional(),
  dueDate: z.coerce.date().optional(),
});

export async function updateQuotaAction(
  id: string,
  formData: z.infer<typeof updateSchema>,
): Promise<ActionResult<{ quotaId: string }>> {
  try {
    await requireAdmin();

    const parsed = updateSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const quota = await updateQuota(prisma, id, parsed.data);

    revalidatePath("/financial/fees");
    return { success: true, data: { quotaId: quota.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteQuotaAction
// ---------------------------------------------------------------------------

export async function deleteQuotaAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteQuota(prisma, id);
    revalidatePath("/financial/fees");
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getQuotasAction
// ---------------------------------------------------------------------------

export async function getQuotasAction(
  condominiumId: string,
  filters?: QuotaFilter,
  pagination?: PaginationParams,
): Promise<ActionResult<PaginatedQuotas>> {
  try {
    await requireAdmin();
    const result = await getQuotas(prisma, condominiumId, filters, pagination);
    return { success: true, data: result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getQuotaByIdAction
// ---------------------------------------------------------------------------

export async function getQuotaByIdAction(
  id: string,
): Promise<ActionResult<QuotaWithCharges | null>> {
  try {
    await requireAdmin();
    const quota = await getQuotaById(prisma, id);
    return { success: true, data: quota };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getReserveFundBalanceAction
// ---------------------------------------------------------------------------

export async function getReserveFundBalanceAction(
  condominiumId: string,
): Promise<ActionResult<{ balance: string; suggestedContribution?: string }>> {
  try {
    await requireAdmin();
    const balance = await getReserveFundBalance(prisma, condominiumId);

    // Also fetch the condominium's reserve fund percentage for the suggestion
    const condo = await prisma.condominium.findUnique({
      where: { id: condominiumId },
      select: { reserveFundPercentage: true },
    });

    return {
      success: true,
      data: {
        balance: balance.toFixed(2),
        suggestedContribution: condo
          ? condo.reserveFundPercentage.toFixed(2)
          : undefined,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getSuggestedReserveFundAction
// ---------------------------------------------------------------------------

export async function getSuggestedReserveFundAction(
  condominiumId: string,
  amount: number,
): Promise<ActionResult<{ suggestedAmount: string }>> {
  try {
    await requireAdmin();

    const condo = await prisma.condominium.findUniqueOrThrow({
      where: { id: condominiumId },
      select: { reserveFundPercentage: true },
    });

    const suggestion = getSuggestedReserveFundContribution(
      new Prisma.Decimal(amount),
      condo.reserveFundPercentage,
    );

    return {
      success: true,
      data: { suggestedAmount: suggestion.toFixed(2) },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getReserveFundStatusAction
// ---------------------------------------------------------------------------

export async function getReserveFundStatusAction(
  condominiumId: string,
): Promise<
  ActionResult<{
    currentBalance: string;
    minimumRequired: string;
    isCompliant: boolean;
    monthlyContribution: string;
    monthlyHistory: Array<{ month: string; amount: string }>;
  }>
> {
  try {
    await requireAdmin();
    const status = await getReserveFundStatus(prisma, condominiumId);

    return {
      success: true,
      data: {
        currentBalance: status.currentBalance.toFixed(2),
        minimumRequired: status.minimumRequired.toFixed(2),
        isCompliant: status.isCompliant,
        monthlyContribution: status.monthlyContribution.toFixed(2),
        monthlyHistory: status.monthlyHistory.map((h) => ({
          month: h.month,
          amount: h.amount.toFixed(2),
        })),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}
