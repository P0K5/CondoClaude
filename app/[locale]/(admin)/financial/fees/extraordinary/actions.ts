"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth/session";
import {
  createQuotaWithCharges,
  calculateDistribution,
} from "@/services/quota.service";
import { Prisma } from "@prisma/client";
import type {
  DistributionMethod,
  ChargeStatus,
  ChargeKind,
} from "@prisma/client";
import type { CustomDistributionEntry } from "@/services/quota.service";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== "ADMIN") {
    throw new Error("Unauthorised: ADMIN role required.");
  }
  return session.user;
}

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Installment schema
// ---------------------------------------------------------------------------

const installmentSchema = z.object({
  dueDate: z.coerce.date(),
  amount: z.number().positive().multipleOf(0.01),
});

const createExtraordinaryFeeSchema = z.object({
  condominiumId: z.string().uuid(),
  description: z.string().min(1, "Description is required"),
  totalAmount: z.number().positive("Total amount must be a positive number"),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  penaltyEnabled: z.boolean().default(false),
  distributionMethod: z.enum(["BY_PERMILAGE", "EQUAL", "CUSTOM"]),
  installments: z
    .array(installmentSchema)
    .min(1, "At least one installment is required")
    .max(12, "Maximum 12 installments allowed"),
  customDistribution: z
    .array(
      z.object({
        unitId: z.string().uuid(),
        amount: z.number().positive().multipleOf(0.01),
      }),
    )
    .optional(),
});

export type CreateExtraordinaryFeeInput = z.infer<
  typeof createExtraordinaryFeeSchema
>;

// ---------------------------------------------------------------------------
// createExtraordinaryFeeAction
//
// Architecture: ONE Quota per installment (each installment is its own quota).
// All installment quotas share the same description (with installment suffix).
// Each quota gets one Charge per active unit with the installment's dueDate.
// ---------------------------------------------------------------------------

export async function createExtraordinaryFeeAction(
  formData: CreateExtraordinaryFeeInput,
): Promise<ActionResult<{ quotaId: string }>> {
  try {
    await requireAdmin();

    const parsed = createExtraordinaryFeeSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const data = parsed.data;

    if (data.periodStart >= data.periodEnd) {
      return {
        success: false,
        error: "Period end must be after period start.",
      };
    }

    // Fetch active units for distribution calculation
    const activeUnits = await prisma.unit.findMany({
      where: { condominiumId: data.condominiumId, isActive: true },
      select: { id: true, permilage: true },
      orderBy: { identifier: "asc" },
    });

    if (activeUnits.length === 0) {
      return {
        success: false,
        error: "No active units found in this condominium.",
      };
    }

    const unitInputs = activeUnits.map(
      (u: { id: string; permilage: Prisma.Decimal }) => ({
        id: u.id,
        permilage: new Prisma.Decimal(u.permilage.toString()),
      }),
    );

    const nInstallments = data.installments.length;

    // Build custom distribution entries per installment if CUSTOM method
    let customDistEntries: CustomDistributionEntry[] | undefined;
    if (data.distributionMethod === "CUSTOM" && data.customDistribution) {
      customDistEntries = data.customDistribution;
    }

    // Create all quotas in a single transaction
    const firstQuotaId = await prisma.$transaction(async (tx) => {
      let firstId: string | null = null;

      for (let i = 0; i < nInstallments; i++) {
        const installment = data.installments[i];
        if (!installment) continue;
        const installmentAmount = installment.amount;
        const installmentAmountDecimal = new Prisma.Decimal(installmentAmount);

        // Calculate per-unit distribution for this installment's amount
        const distribution = calculateDistribution(
          installmentAmountDecimal,
          data.distributionMethod as DistributionMethod,
          unitInputs,
          // For CUSTOM: scale custom amounts proportionally to this installment's amount
          data.distributionMethod === "CUSTOM" && customDistEntries
            ? customDistEntries.map((e) => ({
                unitId: e.unitId,
                amount: parseFloat(
                  new Prisma.Decimal(e.amount)
                    .mul(installmentAmountDecimal)
                    .div(new Prisma.Decimal(data.totalAmount))
                    .toFixed(2, Prisma.Decimal.ROUND_DOWN),
                ),
              }))
            : undefined,
        );

        const suffix = nInstallments > 1 ? ` (${i + 1}/${nInstallments})` : "";
        const quotaDescription = `${data.description}${suffix}`;

        const createdQuota = await tx.quota.create({
          data: {
            condominiumId: data.condominiumId,
            type: "EXTRAORDINARY",
            description: quotaDescription,
            totalAmount: installmentAmountDecimal,
            distributionMethod: data.distributionMethod as DistributionMethod,
            periodStart: data.periodStart,
            periodEnd: data.periodEnd,
            dueDate: installment.dueDate,
            penaltyEnabled: data.penaltyEnabled,
          },
        });

        if (i === 0) {
          firstId = createdQuota.id;
        }

        // Create charges for each active unit
        await tx.charge.createMany({
          data: distribution.map((d) => ({
            condominiumId: data.condominiumId,
            quotaId: createdQuota.id,
            unitId: d.unitId,
            amount: d.amount,
            status: "PENDING" as ChargeStatus,
            kind: "BUDGET" as ChargeKind,
            paidAmount: new Prisma.Decimal(0),
            dueDate: installment.dueDate,
          })),
        });
      }

      return firstId!;
    });

    revalidatePath("/financial/fees");
    return { success: true, data: { quotaId: firstQuotaId } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}
