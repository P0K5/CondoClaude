import { Prisma } from '@prisma/client';
import type {
  PrismaClient,
  AnnualBudget,
  DistributionMethod,
} from '@prisma/client';
import { calculateDistribution } from './quota.service';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreateBudgetDraftData {
  condominiumId: string;
  fiscalYear: number;
  version?: number;
  ordinaryAnnualAmount: number | string;
  reserveFundPercentage?: number | string | null;
  distributionMethod: DistributionMethod;
  installments?: number;
  dueDayOfMonth: number;
  effectiveFromMonth?: number;
  penaltyEnabled?: boolean;
  notes?: string | null;
}

export interface UpdateBudgetDraftData {
  ordinaryAnnualAmount?: number | string;
  reserveFundPercentage?: number | string | null;
  distributionMethod?: DistributionMethod;
  installments?: number;
  dueDayOfMonth?: number;
  effectiveFromMonth?: number;
  penaltyEnabled?: boolean;
  notes?: string | null;
}

export interface ReviseBudgetData {
  newOrdinaryAnnualAmount: number | string;
  effectiveFromMonth: number;
  reason?: string | null;
}

export interface ActivateBudgetResult {
  budget: AnnualBudget;
  quotasCreated: number;
  chargesCreated: number;
}

export interface ReviseBudgetResult {
  newBudget: AnnualBudget;
  oldBudget: AnnualBudget;
  adjustmentChargesCreated: number;
  creditEntriesCreated: number;
  futureChargesRegenerated: number;
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for testing)
// ---------------------------------------------------------------------------

/**
 * Get the last day of a month (1-indexed month).
 */
export function lastDayOfMonth(year: number, month: number): number {
  // new Date(year, month, 0) gives the last day of the previous month,
  // so month (1-based) gives last day of that month.
  return new Date(year, month, 0).getDate();
}

/**
 * Clamp a day-of-month to the last valid day of the given month.
 */
export function clampDayToMonth(year: number, month: number, day: number): number {
  const last = lastDayOfMonth(year, month);
  return Math.min(day, last);
}

/**
 * Compute the monthly installment amount for a given month index (0-based).
 * The last installment absorbs any remainder from rounding.
 *
 * @param ordinaryAnnualAmount  Total annual amount
 * @param installments          Total number of installments (e.g. 12)
 * @param monthIndex            0-based index of this installment (0 = first)
 */
export function computeMonthlyInstallment(
  ordinaryAnnualAmount: Prisma.Decimal,
  installments: number,
  monthIndex: number, // 0-based
): Prisma.Decimal {
  const installmentsDec = new Prisma.Decimal(installments);
  const isLastInstallment = monthIndex === installments - 1;

  if (isLastInstallment) {
    // Compute sum of all prior installments (each rounded down) and subtract
    const baseInstallment = new Prisma.Decimal(
      ordinaryAnnualAmount.div(installmentsDec).toFixed(2, Prisma.Decimal.ROUND_DOWN),
    );
    const priorSum = baseInstallment.mul(new Prisma.Decimal(installments - 1));
    return ordinaryAnnualAmount.sub(priorSum);
  }

  return new Prisma.Decimal(
    ordinaryAnnualAmount.div(installmentsDec).toFixed(2, Prisma.Decimal.ROUND_DOWN),
  );
}

// ---------------------------------------------------------------------------
// CRUD — Draft management
// ---------------------------------------------------------------------------

/**
 * Create a DRAFT annual budget for a condominium/fiscal-year.
 * Throws if a budget with the same (condominiumId, fiscalYear, version) already exists.
 */
export async function createBudgetDraft(
  prisma: PrismaClient,
  data: CreateBudgetDraftData,
): Promise<AnnualBudget> {
  const version = data.version ?? 1;

  // Validate no duplicate (condominiumId, fiscalYear, version)
  const existing = await prisma.annualBudget.findFirst({
    where: { condominiumId: data.condominiumId, fiscalYear: data.fiscalYear, version },
  });
  if (existing) {
    throw new Error(
      `A budget already exists for condominium ${data.condominiumId}, fiscal year ${data.fiscalYear}, version ${version}.`,
    );
  }

  return prisma.annualBudget.create({
    data: {
      condominiumId: data.condominiumId,
      fiscalYear: data.fiscalYear,
      version,
      status: 'DRAFT',
      ordinaryAnnualAmount: new Prisma.Decimal(data.ordinaryAnnualAmount),
      reserveFundPercentage: data.reserveFundPercentage != null
        ? new Prisma.Decimal(data.reserveFundPercentage)
        : new Prisma.Decimal(0),
      distributionMethod: data.distributionMethod,
      installments: data.installments ?? 12,
      dueDayOfMonth: data.dueDayOfMonth,
      effectiveFromMonth: data.effectiveFromMonth ?? 1,
      penaltyEnabled: data.penaltyEnabled ?? false,
      notes: data.notes ?? null,
    },
  });
}

/**
 * Update a DRAFT budget. Throws if the budget is ACTIVE or SUPERSEDED.
 */
export async function updateBudgetDraft(
  prisma: PrismaClient,
  id: string,
  data: UpdateBudgetDraftData,
): Promise<AnnualBudget> {
  const budget = await prisma.annualBudget.findUniqueOrThrow({ where: { id } });

  if (budget.status !== 'DRAFT') {
    throw new Error(
      `Budget ${id} cannot be updated because it is ${budget.status}. Only DRAFT budgets can be modified.`,
    );
  }

  return prisma.annualBudget.update({
    where: { id },
    data: {
      ...(data.ordinaryAnnualAmount !== undefined && {
        ordinaryAnnualAmount: new Prisma.Decimal(data.ordinaryAnnualAmount),
      }),
      ...(data.reserveFundPercentage !== undefined && {
        reserveFundPercentage: data.reserveFundPercentage != null
          ? new Prisma.Decimal(data.reserveFundPercentage)
          : new Prisma.Decimal(0),
      }),
      ...(data.distributionMethod !== undefined && {
        distributionMethod: data.distributionMethod,
      }),
      ...(data.installments !== undefined && { installments: data.installments }),
      ...(data.dueDayOfMonth !== undefined && { dueDayOfMonth: data.dueDayOfMonth }),
      ...(data.effectiveFromMonth !== undefined && {
        effectiveFromMonth: data.effectiveFromMonth,
      }),
      ...(data.penaltyEnabled !== undefined && { penaltyEnabled: data.penaltyEnabled }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });
}

/**
 * Delete a DRAFT budget. Throws if the budget is not DRAFT.
 */
export async function deleteBudgetDraft(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const budget = await prisma.annualBudget.findUniqueOrThrow({ where: { id } });

  if (budget.status !== 'DRAFT') {
    throw new Error(
      `Budget ${id} cannot be deleted because it is ${budget.status}. Only DRAFT budgets can be deleted.`,
    );
  }

  await prisma.annualBudget.delete({ where: { id } });
}

// ---------------------------------------------------------------------------
// activateBudget — the big one
// ---------------------------------------------------------------------------

/**
 * Activate a DRAFT budget:
 * 1. Validate no other ACTIVE budget exists for the same (condominiumId, fiscalYear)
 * 2. For each month from effectiveFromMonth to 12, create ORDINARY + RESERVE_FUND quotas
 *    and their per-unit BUDGET Charges
 * 3. Write an AuditLog entry
 *
 * All DB operations run inside a single transaction.
 */
export async function activateBudget(
  prisma: PrismaClient,
  id: string,
  approvedBy: string,
): Promise<ActivateBudgetResult> {
  return prisma.$transaction(async (tx) => {
    // 1. Fetch and validate
    const budget = await tx.annualBudget.findUniqueOrThrow({ where: { id } });

    if (budget.status !== 'DRAFT') {
      throw new Error(
        `Budget ${id} is ${budget.status}. Only DRAFT budgets can be activated.`,
      );
    }

    const { condominiumId, fiscalYear } = budget;

    // 2. Validate no other ACTIVE budget for this (condominiumId, fiscalYear)
    const activeConflict = await tx.annualBudget.findFirst({
      where: { condominiumId, fiscalYear, status: 'ACTIVE' },
    });
    if (activeConflict) {
      throw new Error(
        `An ACTIVE budget (id: ${activeConflict.id}) already exists for condominium ${condominiumId}, fiscal year ${fiscalYear}.`,
      );
    }

    // 3. Resolve reserveFundPercentage — fallback to condo's setting if null/zero
    let rfPercentage = budget.reserveFundPercentage;
    if (!rfPercentage || rfPercentage.isZero()) {
      const condo = await tx.condominium.findUniqueOrThrow({
        where: { id: condominiumId },
        select: { reserveFundPercentage: true },
      });
      rfPercentage = condo.reserveFundPercentage;
    }

    // 4. Update budget to ACTIVE
    const activatedBudget = await tx.annualBudget.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        approvedAt: new Date(),
        approvedBy,
      },
    });

    // 5. Fetch active units
    const activeUnits = await tx.unit.findMany({
      where: { condominiumId, isActive: true },
      select: { id: true, permilage: true },
    });

    if (activeUnits.length === 0) {
      throw new Error(`No active units found in condominium ${condominiumId}.`);
    }

    const ordinaryAnnualAmount = budget.ordinaryAnnualAmount;
    const installments = budget.installments;
    const effectiveFromMonth = budget.effectiveFromMonth; // 1-based
    let quotasCreated = 0;
    let chargesCreated = 0;

    // 5. For each month from effectiveFromMonth to 12
    for (let month = effectiveFromMonth; month <= 12; month++) {
      const monthIndex = month - 1; // 0-based
      // installment index within the budget's range:
      // if effectiveFromMonth=1, installmentIndex 0..11 for months 1..12
      // if effectiveFromMonth=3, installmentIndex 0..(12-3) for months 3..12
      const installmentIndex = month - effectiveFromMonth; // 0-based within this budget

      const periodStart = new Date(fiscalYear, monthIndex, 1);
      const lastDay = lastDayOfMonth(fiscalYear, month);
      const periodEnd = new Date(fiscalYear, monthIndex, lastDay);
      const dueDayClamped = clampDayToMonth(fiscalYear, month, budget.dueDayOfMonth);
      const dueDate = new Date(fiscalYear, monthIndex, dueDayClamped);

      // Compute monthly ordinary amount
      // installments reflects total months in budget (effectiveFromMonth..12)
      const monthsInBudget = 13 - effectiveFromMonth;
      const monthlyOrdinaryAmount = computeMonthlyInstallment(
        ordinaryAnnualAmount,
        Math.min(installments, monthsInBudget),
        installmentIndex,
      );

      // Distribute ordinary amount across units
      const ordinaryDistribution = calculateDistribution(
        monthlyOrdinaryAmount,
        budget.distributionMethod,
        activeUnits,
      );

      const monthName = MONTH_NAMES_PT[monthIndex]!;

      // Create ORDINARY Quota
      const ordinaryQuota = await tx.quota.create({
        data: {
          condominiumId,
          type: 'ORDINARY',
          description: `Quota Ordinária — ${monthName} ${fiscalYear}`,
          totalAmount: monthlyOrdinaryAmount,
          distributionMethod: budget.distributionMethod,
          periodStart,
          periodEnd,
          dueDate,
          status: 'ACTIVE',
          budgetId: budget.id,
          penaltyEnabled: budget.penaltyEnabled,
        },
      });
      quotasCreated++;

      // Create BUDGET Charges for ORDINARY quota
      await tx.charge.createMany({
        data: ordinaryDistribution.map((d) => ({
          condominiumId,
          quotaId: ordinaryQuota.id,
          unitId: d.unitId,
          amount: d.amount,
          status: 'PENDING' as const,
          paidAmount: new Prisma.Decimal(0),
          dueDate,
          kind: 'BUDGET' as const,
        })),
      });
      chargesCreated += ordinaryDistribution.length;

      // Compute RF per-unit amounts
      // For each unit: rfAmount = parentChargeAmount * rfPercentage / 100 (ROUND_DOWN)
      const rfAmounts: Array<{ unitId: string; amount: Prisma.Decimal }> = [];
      let rfTotal = new Prisma.Decimal(0);

      // Find the unit with the largest permilage for remainder absorption
      const largestPermilageUnit = activeUnits.reduce((max, u) =>
        u.permilage.greaterThan(max.permilage) ? u : max,
      );

      for (const dist of ordinaryDistribution) {
        const rawRf = dist.amount.mul(rfPercentage).div(new Prisma.Decimal(100));
        const roundedRf = new Prisma.Decimal(rawRf.toFixed(2, Prisma.Decimal.ROUND_DOWN));
        rfAmounts.push({ unitId: dist.unitId, amount: roundedRf });
        rfTotal = rfTotal.add(roundedRf);
      }

      // Absorb rounding remainder in largest-permilage unit
      const expectedRfTotal = monthlyOrdinaryAmount
        .mul(rfPercentage)
        .div(new Prisma.Decimal(100));
      const rfRemainder = new Prisma.Decimal(
        expectedRfTotal.toFixed(2, Prisma.Decimal.ROUND_DOWN),
      ).sub(rfTotal);

      if (!rfRemainder.isZero()) {
        const largestRfEntry = rfAmounts.find(
          (r) => r.unitId === largestPermilageUnit.id,
        );
        if (largestRfEntry) {
          largestRfEntry.amount = largestRfEntry.amount.add(rfRemainder);
          rfTotal = rfTotal.add(rfRemainder);
        }
      }

      const rfTotalAmount = rfAmounts.reduce(
        (sum, r) => sum.add(r.amount),
        new Prisma.Decimal(0),
      );

      // Create RESERVE_FUND Quota
      const rfQuota = await tx.quota.create({
        data: {
          condominiumId,
          type: 'RESERVE_FUND',
          description: `Fundo de Reserva — ${monthName} ${fiscalYear}`,
          totalAmount: rfTotalAmount,
          distributionMethod: 'CUSTOM',
          periodStart,
          periodEnd,
          dueDate,
          status: 'ACTIVE',
          budgetId: budget.id,
          parentQuotaId: ordinaryQuota.id,
          penaltyEnabled: false,
        },
      });
      quotasCreated++;

      // Create BUDGET Charges for RESERVE_FUND quota
      await tx.charge.createMany({
        data: rfAmounts.map((r) => ({
          condominiumId,
          quotaId: rfQuota.id,
          unitId: r.unitId,
          amount: r.amount,
          status: 'PENDING' as const,
          paidAmount: new Prisma.Decimal(0),
          dueDate,
          kind: 'BUDGET' as const,
        })),
      });
      chargesCreated += rfAmounts.length;
    }

    // 6. Write AuditLog
    await tx.auditLog.create({
      data: {
        action: 'BUDGET_ACTIVATED',
        entityType: 'AnnualBudget',
        entityId: budget.id,
        userId: approvedBy,
        condominiumId,
        details: {
          fiscalYear,
          quotasCreated,
          chargesCreated,
        },
      },
    });

    // 7. Return
    return { budget: activatedBudget, quotasCreated, chargesCreated };
  });
}

// ---------------------------------------------------------------------------
// reviseBudget
// ---------------------------------------------------------------------------

/**
 * Revise an ACTIVE budget:
 * - Creates a new budget version (ACTIVE) that supersedes the current one
 * - For past months (1..effectiveFromMonth-1): compute deltas and create
 *   ADJUSTMENT charges or UnitCreditEntries
 * - For future months (effectiveFromMonth..12): delete unpaid charges,
 *   supersede old quotas, regenerate quotas+charges from new budget
 * - Writes an AuditLog entry
 *
 * All operations run inside a single transaction.
 */
export async function reviseBudget(
  prisma: PrismaClient,
  currentBudgetId: string,
  data: ReviseBudgetData,
  approvedBy: string,
): Promise<ReviseBudgetResult> {
  return prisma.$transaction(async (tx) => {
    // 1. Fetch and validate current budget is ACTIVE
    const currentBudget = await tx.annualBudget.findUniqueOrThrow({
      where: { id: currentBudgetId },
    });

    if (currentBudget.status !== 'ACTIVE') {
      throw new Error(
        `Budget ${currentBudgetId} is ${currentBudget.status}. Only ACTIVE budgets can be revised.`,
      );
    }

    const { condominiumId, fiscalYear } = currentBudget;
    const newVersion = currentBudget.version + 1;
    const effectiveFromMonth = data.effectiveFromMonth;
    const newOrdinaryAnnualAmount = new Prisma.Decimal(data.newOrdinaryAnnualAmount);

    // 2. Resolve reserve fund percentage from new or current budget
    let rfPercentage = currentBudget.reserveFundPercentage;
    if (!rfPercentage || rfPercentage.isZero()) {
      const condo = await tx.condominium.findUniqueOrThrow({
        where: { id: condominiumId },
        select: { reserveFundPercentage: true },
      });
      rfPercentage = condo.reserveFundPercentage;
    }

    // 3. Fetch active units
    const activeUnits = await tx.unit.findMany({
      where: { condominiumId, isActive: true },
      select: { id: true, permilage: true },
    });

    if (activeUnits.length === 0) {
      throw new Error(`No active units found in condominium ${condominiumId}.`);
    }

    const largestPermilageUnit = activeUnits.reduce((max, u) =>
      u.permilage.greaterThan(max.permilage) ? u : max,
    );

    // 4. Create new budget (ACTIVE immediately)
    const newBudget = await tx.annualBudget.create({
      data: {
        condominiumId,
        fiscalYear,
        version: newVersion,
        status: 'ACTIVE',
        ordinaryAnnualAmount: newOrdinaryAnnualAmount,
        reserveFundPercentage: currentBudget.reserveFundPercentage,
        distributionMethod: currentBudget.distributionMethod,
        installments: currentBudget.installments,
        dueDayOfMonth: currentBudget.dueDayOfMonth,
        effectiveFromMonth,
        previousBudgetId: currentBudget.id,
        penaltyEnabled: currentBudget.penaltyEnabled,
        notes: data.reason ?? null,
        approvedAt: new Date(),
        approvedBy,
      },
    });

    // 5. Mark current budget as SUPERSEDED
    const updatedOldBudget = await tx.annualBudget.update({
      where: { id: currentBudgetId },
      data: { status: 'SUPERSEDED' },
    });

    let adjustmentChargesCreated = 0;
    let creditEntriesCreated = 0;
    let futureChargesRegenerated = 0;

    // 6. Past months: 1 .. (effectiveFromMonth - 1)
    for (let month = 1; month < effectiveFromMonth; month++) {
      const monthIndex = month - 1;

      // Find the old budget's ordinary quota for this month
      const oldQuotasForMonth = await tx.quota.findMany({
        where: {
          budgetId: currentBudgetId,
          type: 'ORDINARY',
          periodStart: new Date(fiscalYear, monthIndex, 1),
        },
        include: {
          charges: {
            where: { kind: 'BUDGET' },
          },
        },
      });

      // Compute new total for this month using current budget's distribution
      const newMonthlyTotal = computeMonthlyShare(
        month,
        currentBudget.effectiveFromMonth,
        currentBudget.installments,
        newOrdinaryAnnualAmount,
      );
      const newDistribution = calculateDistribution(
        newMonthlyTotal,
        currentBudget.distributionMethod,
        activeUnits,
      );

      // For each active unit, compute the delta
      for (const unit of activeUnits) {
        // Old share: sum of BUDGET ordinary charges for this unit from old quotas
        let oldShare = new Prisma.Decimal(0);
        for (const quota of oldQuotasForMonth) {
          const charge = quota.charges.find((c) => c.unitId === unit.id);
          if (charge) {
            oldShare = oldShare.add(charge.amount);
          }
        }

        // New share from new distribution
        const newShareEntry = newDistribution.find((d) => d.unitId === unit.id);
        const newShare = newShareEntry ? newShareEntry.amount : new Prisma.Decimal(0);

        const delta = newShare.sub(oldShare);

        if (delta.greaterThan(new Prisma.Decimal(0))) {
          // Unit owes more — create ADJUSTMENT charge
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          await tx.charge.create({
            data: {
              condominiumId,
              unitId: unit.id,
              amount: delta,
              status: 'PENDING',
              paidAmount: new Prisma.Decimal(0),
              dueDate: today,
              kind: 'ADJUSTMENT',
            },
          });
          adjustmentChargesCreated++;
        } else if (delta.lessThan(new Prisma.Decimal(0))) {
          // Unit overpaid — create credit entry
          await tx.unitCreditEntry.create({
            data: {
              condominiumId,
              unitId: unit.id,
              amount: delta.abs(),
              source: 'BUDGET_REVISION',
              sourceRef: newBudget.id,
            },
          });
          creditEntriesCreated++;
        }
      }
    }

    // 7. Future months: effectiveFromMonth .. 12
    for (let month = effectiveFromMonth; month <= 12; month++) {
      const monthIndex = month - 1;
      const periodStart = new Date(fiscalYear, monthIndex, 1);

      // Find old quotas for this month (both ORDINARY and RESERVE_FUND)
      const oldQuotasForMonth = await tx.quota.findMany({
        where: {
          budgetId: currentBudgetId,
          periodStart,
        },
        include: {
          charges: {
            where: { kind: 'BUDGET' },
          },
        },
      });

      // Validate no paid charges exist for this month
      for (const quota of oldQuotasForMonth) {
        const paidCharges = quota.charges.filter(
          (c) => new Prisma.Decimal(c.paidAmount).greaterThan(new Prisma.Decimal(0)),
        );
        if (paidCharges.length > 0) {
          const monthName = MONTH_NAMES_PT[monthIndex]!;
          throw new Error(
            `Cannot revise: charges for month ${monthName} ${fiscalYear} (month ${month}) have partial/full payments. Settle these charges first.`,
          );
        }
      }

      // Delete unpaid charges and supersede old quotas
      for (const quota of oldQuotasForMonth) {
        await tx.charge.deleteMany({
          where: { quotaId: quota.id, kind: 'BUDGET' },
        });
        await tx.quota.update({
          where: { id: quota.id },
          data: { status: 'SUPERSEDED' },
        });
      }

      // Regenerate quotas and charges from new budget
      const lastDay = lastDayOfMonth(fiscalYear, month);
      const periodEnd = new Date(fiscalYear, monthIndex, lastDay);
      const dueDayClamped = clampDayToMonth(fiscalYear, month, newBudget.dueDayOfMonth);
      const dueDate = new Date(fiscalYear, monthIndex, dueDayClamped);

      const monthsInNewBudget = 13 - effectiveFromMonth;
      const installmentIndex = month - effectiveFromMonth;
      const monthlyOrdinaryAmount = computeMonthlyInstallment(
        newOrdinaryAnnualAmount,
        Math.min(newBudget.installments, monthsInNewBudget),
        installmentIndex,
      );

      const ordinaryDistribution = calculateDistribution(
        monthlyOrdinaryAmount,
        newBudget.distributionMethod,
        activeUnits,
      );

      const monthName = MONTH_NAMES_PT[monthIndex]!;

      // Create ORDINARY Quota
      const ordinaryQuota = await tx.quota.create({
        data: {
          condominiumId,
          type: 'ORDINARY',
          description: `Quota Ordinária — ${monthName} ${fiscalYear}`,
          totalAmount: monthlyOrdinaryAmount,
          distributionMethod: newBudget.distributionMethod,
          periodStart,
          periodEnd,
          dueDate,
          status: 'ACTIVE',
          budgetId: newBudget.id,
          penaltyEnabled: newBudget.penaltyEnabled,
        },
      });

      await tx.charge.createMany({
        data: ordinaryDistribution.map((d) => ({
          condominiumId,
          quotaId: ordinaryQuota.id,
          unitId: d.unitId,
          amount: d.amount,
          status: 'PENDING' as const,
          paidAmount: new Prisma.Decimal(0),
          dueDate,
          kind: 'BUDGET' as const,
        })),
      });
      futureChargesRegenerated += ordinaryDistribution.length;

      // RF amounts
      const rfAmounts: Array<{ unitId: string; amount: Prisma.Decimal }> = [];
      let rfTotal = new Prisma.Decimal(0);

      for (const dist of ordinaryDistribution) {
        const rawRf = dist.amount.mul(rfPercentage).div(new Prisma.Decimal(100));
        const roundedRf = new Prisma.Decimal(rawRf.toFixed(2, Prisma.Decimal.ROUND_DOWN));
        rfAmounts.push({ unitId: dist.unitId, amount: roundedRf });
        rfTotal = rfTotal.add(roundedRf);
      }

      const expectedRfTotal = monthlyOrdinaryAmount
        .mul(rfPercentage)
        .div(new Prisma.Decimal(100));
      const rfRemainder = new Prisma.Decimal(
        expectedRfTotal.toFixed(2, Prisma.Decimal.ROUND_DOWN),
      ).sub(rfTotal);

      if (!rfRemainder.isZero()) {
        const largestRfEntry = rfAmounts.find(
          (r) => r.unitId === largestPermilageUnit.id,
        );
        if (largestRfEntry) {
          largestRfEntry.amount = largestRfEntry.amount.add(rfRemainder);
        }
      }

      const rfTotalAmount = rfAmounts.reduce(
        (sum, r) => sum.add(r.amount),
        new Prisma.Decimal(0),
      );

      const rfQuota = await tx.quota.create({
        data: {
          condominiumId,
          type: 'RESERVE_FUND',
          description: `Fundo de Reserva — ${monthName} ${fiscalYear}`,
          totalAmount: rfTotalAmount,
          distributionMethod: 'CUSTOM',
          periodStart,
          periodEnd,
          dueDate,
          status: 'ACTIVE',
          budgetId: newBudget.id,
          parentQuotaId: ordinaryQuota.id,
          penaltyEnabled: false,
        },
      });

      await tx.charge.createMany({
        data: rfAmounts.map((r) => ({
          condominiumId,
          quotaId: rfQuota.id,
          unitId: r.unitId,
          amount: r.amount,
          status: 'PENDING' as const,
          paidAmount: new Prisma.Decimal(0),
          dueDate,
          kind: 'BUDGET' as const,
        })),
      });
      futureChargesRegenerated += rfAmounts.length;
    }

    // 8. Write AuditLog
    await tx.auditLog.create({
      data: {
        action: 'BUDGET_REVISED',
        entityType: 'AnnualBudget',
        entityId: newBudget.id,
        userId: approvedBy,
        condominiumId,
        details: {
          oldBudgetId: currentBudgetId,
          newBudgetId: newBudget.id,
          effectiveFromMonth,
          adjustmentChargesCreated,
          creditEntriesCreated,
          futureChargesRegenerated,
        },
      },
    });

    return {
      newBudget,
      oldBudget: updatedOldBudget,
      adjustmentChargesCreated,
      creditEntriesCreated,
      futureChargesRegenerated,
    };
  });
}

// ---------------------------------------------------------------------------
// Private helper used inside reviseBudget past-months loop
// ---------------------------------------------------------------------------

/**
 * Compute the monthly ordinary amount for a specific calendar month
 * under the given budget parameters. Used for past-month delta calculation.
 */
function computeMonthlyShare(
  month: number,
  budgetEffectiveFromMonth: number,
  budgetInstallments: number,
  annualAmount: Prisma.Decimal,
): Prisma.Decimal {
  const monthsInBudget = 13 - budgetEffectiveFromMonth;
  const installmentIndex = month - budgetEffectiveFromMonth;
  return computeMonthlyInstallment(
    annualAmount,
    Math.min(budgetInstallments, monthsInBudget),
    installmentIndex,
  );
}

// ---------------------------------------------------------------------------
// Query functions
// ---------------------------------------------------------------------------

/**
 * Get a single budget by ID, or throw if not found.
 */
export async function getBudget(
  prisma: PrismaClient,
  id: string,
): Promise<AnnualBudget> {
  return prisma.annualBudget.findUniqueOrThrow({ where: { id } });
}

/**
 * List budgets for a condominium, optionally filtered by fiscal year.
 * Ordered by fiscalYear desc, version desc.
 */
export async function listBudgets(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear?: number,
): Promise<AnnualBudget[]> {
  return prisma.annualBudget.findMany({
    where: {
      condominiumId,
      ...(fiscalYear !== undefined && { fiscalYear }),
    },
    orderBy: [{ fiscalYear: 'desc' }, { version: 'desc' }],
  });
}

/**
 * Get the currently ACTIVE budget for a condominium and fiscal year.
 * Returns null if no active budget exists.
 */
export async function getActiveBudget(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear: number,
): Promise<AnnualBudget | null> {
  return prisma.annualBudget.findFirst({
    where: { condominiumId, fiscalYear, status: 'ACTIVE' },
  });
}
