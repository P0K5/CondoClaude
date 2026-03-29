import { Prisma } from '@prisma/client';
import type {
  PrismaClient,
  QuotaType,
  DistributionMethod,
  ChargeStatus,
} from '@prisma/client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface QuotaFilter {
  search?: string;
  type?: QuotaType;
  distributionMethod?: DistributionMethod;
  isRecurring?: boolean;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginatedQuotas {
  quotas: QuotaWithProgress[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type QuotaWithCharges = Prisma.QuotaGetPayload<{
  include: {
    charges: {
      include: { unit: true; payments: true };
    };
  };
}>;

export interface QuotaWithProgress {
  id: string;
  condominiumId: string;
  type: QuotaType;
  description: string;
  totalAmount: Prisma.Decimal;
  distributionMethod: DistributionMethod;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  isRecurring: boolean;
  createdAt: Date;
  updatedAt: Date;
  collectedAmount: Prisma.Decimal;
  chargeCount: number;
}

export interface UnitDistribution {
  unitId: string;
  amount: Prisma.Decimal;
  roundingAdjustment: Prisma.Decimal;
}

export interface CustomDistributionEntry {
  unitId: string;
  amount: number;
}

export interface CreateQuotaWithChargesData {
  condominiumId: string;
  type: QuotaType;
  description: string;
  totalAmount: number;
  distributionMethod: DistributionMethod;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  isRecurring?: boolean;
  customDistribution?: CustomDistributionEntry[];
}

export interface UpdateQuotaData {
  description?: string;
  dueDate?: Date;
}

interface ActiveUnit {
  id: string;
  permilage: Prisma.Decimal;
}

// ---------------------------------------------------------------------------
// Distribution calculation
// ---------------------------------------------------------------------------

/**
 * Calculate how a total amount is distributed across units.
 *
 * All arithmetic uses Prisma.Decimal to avoid floating-point errors.
 * The rounding remainder is assigned to the unit with the largest permilage.
 */
export function calculateDistribution(
  totalAmount: Prisma.Decimal,
  method: DistributionMethod,
  units: ActiveUnit[],
  customDistribution?: CustomDistributionEntry[],
): UnitDistribution[] {
  if (units.length === 0) {
    return [];
  }

  switch (method) {
    case 'BY_PERMILAGE':
      return distributeByPermilage(totalAmount, units);
    case 'EQUAL':
      return distributeEqual(totalAmount, units);
    case 'CUSTOM':
      return distributeCustom(totalAmount, units, customDistribution ?? []);
    default:
      throw new Error(`Unknown distribution method: ${method}`);
  }
}

function distributeByPermilage(
  totalAmount: Prisma.Decimal,
  units: ActiveUnit[],
): UnitDistribution[] {
  const totalPermilage = units.reduce(
    (sum, u) => sum.add(u.permilage),
    new Prisma.Decimal(0),
  );

  if (totalPermilage.isZero()) {
    throw new Error('Total permilage of active units is zero; cannot distribute by permilage.');
  }

  // Calculate raw amounts (truncated to 2 decimal places)
  const results: Array<{
    unitId: string;
    rawAmount: Prisma.Decimal;
    permilage: Prisma.Decimal;
  }> = units.map((u) => {
    const rawAmount = totalAmount.mul(u.permilage).div(totalPermilage);
    // Truncate to 2 decimal places (floor)
    const truncated = new Prisma.Decimal(
      rawAmount.toFixed(2, Prisma.Decimal.ROUND_DOWN),
    );
    return {
      unitId: u.id,
      rawAmount: truncated,
      permilage: u.permilage,
    };
  });

  // Calculate sum of truncated amounts
  const distributedSum = results.reduce(
    (sum, r) => sum.add(r.rawAmount),
    new Prisma.Decimal(0),
  );

  // Remainder goes to the unit with the largest permilage
  const remainder = totalAmount.sub(distributedSum);

  // Find the unit with the largest permilage
  let largestIdx = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i]!.permilage.greaterThan(results[largestIdx]!.permilage)) {
      largestIdx = i;
    }
  }

  return results.map((r, i) => {
    const adjustment = i === largestIdx ? remainder : new Prisma.Decimal(0);
    return {
      unitId: r.unitId,
      amount: r.rawAmount.add(adjustment),
      roundingAdjustment: adjustment,
    };
  });
}

function distributeEqual(
  totalAmount: Prisma.Decimal,
  units: ActiveUnit[],
): UnitDistribution[] {
  const count = new Prisma.Decimal(units.length);
  const perUnit = new Prisma.Decimal(
    totalAmount.div(count).toFixed(2, Prisma.Decimal.ROUND_DOWN),
  );

  const distributedSum = perUnit.mul(count);
  const remainder = totalAmount.sub(distributedSum);

  // Find the unit with the largest permilage for remainder assignment
  let largestIdx = 0;
  for (let i = 1; i < units.length; i++) {
    if (units[i]!.permilage.greaterThan(units[largestIdx]!.permilage)) {
      largestIdx = i;
    }
  }

  return units.map((u, i) => {
    const adjustment = i === largestIdx ? remainder : new Prisma.Decimal(0);
    return {
      unitId: u.id,
      amount: perUnit.add(adjustment),
      roundingAdjustment: adjustment,
    };
  });
}

function distributeCustom(
  totalAmount: Prisma.Decimal,
  units: ActiveUnit[],
  customDistribution: CustomDistributionEntry[],
): UnitDistribution[] {
  const unitIds = new Set(units.map((u) => u.id));

  // Validate all custom entries reference active units
  for (const entry of customDistribution) {
    if (!unitIds.has(entry.unitId)) {
      throw new Error(
        `Custom distribution references unit "${entry.unitId}" which is not an active unit.`,
      );
    }
  }

  // Validate all active units are covered
  const coveredIds = new Set(customDistribution.map((e) => e.unitId));
  for (const u of units) {
    if (!coveredIds.has(u.id)) {
      throw new Error(
        `Custom distribution is missing unit "${u.id}". All active units must be included.`,
      );
    }
  }

  // Validate sum matches totalAmount exactly
  const customSum = customDistribution.reduce(
    (sum, e) => sum.add(new Prisma.Decimal(e.amount)),
    new Prisma.Decimal(0),
  );

  if (!customSum.equals(totalAmount)) {
    throw new Error(
      `Custom distribution sum (${customSum.toFixed(2)}) does not match total amount (${totalAmount.toFixed(2)}).`,
    );
  }

  return customDistribution.map((entry) => ({
    unitId: entry.unitId,
    amount: new Prisma.Decimal(entry.amount),
    roundingAdjustment: new Prisma.Decimal(0),
  }));
}

// ---------------------------------------------------------------------------
// Service functions
// All functions accept a PrismaClient instance (pure, no global import)
// ---------------------------------------------------------------------------

/**
 * Create a Quota and its associated Charges in a single Prisma transaction.
 * Only active units (isActive: true) receive charges.
 */
export async function createQuotaWithCharges(
  prisma: PrismaClient,
  data: CreateQuotaWithChargesData,
): Promise<QuotaWithCharges> {
  const activeUnits = await prisma.unit.findMany({
    where: { condominiumId: data.condominiumId, isActive: true },
    select: { id: true, permilage: true },
    orderBy: { identifier: 'asc' },
  });

  if (activeUnits.length === 0) {
    throw new Error('No active units found in this condominium. Cannot create charges.');
  }

  const totalAmountDecimal = new Prisma.Decimal(data.totalAmount);
  const distribution = calculateDistribution(
    totalAmountDecimal,
    data.distributionMethod,
    activeUnits as ActiveUnit[],
    data.customDistribution,
  );

  const result = await prisma.$transaction(async (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => {
    const quota = await tx.quota.create({
      data: {
        condominiumId: data.condominiumId,
        type: data.type,
        description: data.description,
        totalAmount: totalAmountDecimal,
        distributionMethod: data.distributionMethod,
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        dueDate: data.dueDate,
        isRecurring: data.isRecurring ?? false,
      },
    });

    // Create all charges
    for (const dist of distribution) {
      await tx.charge.create({
        data: {
          condominiumId: data.condominiumId,
          quotaId: quota.id,
          unitId: dist.unitId,
          amount: dist.amount,
          status: 'PENDING',
          paidAmount: new Prisma.Decimal(0),
          dueDate: data.dueDate,
        },
      });
    }

    // Return the full quota with charges
    return tx.quota.findUniqueOrThrow({
      where: { id: quota.id },
      include: {
        charges: {
          include: { unit: true, payments: true },
        },
      },
    });
  });

  return result as QuotaWithCharges;
}

/**
 * List quotas for a condominium with optional filtering and pagination.
 * Includes collection progress (collected/total) per quota.
 */
export async function getQuotas(
  prisma: PrismaClient,
  condominiumId: string,
  filters: QuotaFilter = {},
  pagination: PaginationParams = {},
): Promise<PaginatedQuotas> {
  const page = Math.max(1, pagination.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, pagination.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.QuotaWhereInput = { condominiumId };

  if (filters.type !== undefined) {
    where.type = filters.type;
  }

  if (filters.distributionMethod !== undefined) {
    where.distributionMethod = filters.distributionMethod;
  }

  if (filters.isRecurring !== undefined) {
    where.isRecurring = filters.isRecurring;
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.description = { contains: term, mode: 'insensitive' };
  }

  const [quotas, total] = await prisma.$transaction([
    prisma.quota.findMany({
      where,
      include: {
        charges: {
          select: { paidAmount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.quota.count({ where }),
  ]);

  const quotasWithProgress: QuotaWithProgress[] = quotas.map((q) => {
    const collectedAmount = q.charges.reduce(
      (sum, c) => sum.add(c.paidAmount),
      new Prisma.Decimal(0),
    );
    return {
      id: q.id,
      condominiumId: q.condominiumId,
      type: q.type,
      description: q.description,
      totalAmount: q.totalAmount,
      distributionMethod: q.distributionMethod,
      periodStart: q.periodStart,
      periodEnd: q.periodEnd,
      dueDate: q.dueDate,
      isRecurring: q.isRecurring,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      collectedAmount,
      chargeCount: q.charges.length,
    };
  });

  return {
    quotas: quotasWithProgress,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Get a single quota by ID, with all charges and payment summaries.
 */
export async function getQuotaById(
  prisma: PrismaClient,
  id: string,
): Promise<QuotaWithCharges | null> {
  return prisma.quota.findUnique({
    where: { id },
    include: {
      charges: {
        include: { unit: true, payments: true },
      },
    },
  }) as Promise<QuotaWithCharges | null>;
}

/**
 * Update a quota. Only `description` and `dueDate` are editable.
 * Blocks changes to `totalAmount`/`distributionMethod` if any charge has payments.
 */
export async function updateQuota(
  prisma: PrismaClient,
  id: string,
  data: UpdateQuotaData,
): Promise<QuotaWithCharges> {
  // Verify quota exists
  await prisma.quota.findUniqueOrThrow({ where: { id } });

  const quota = await prisma.quota.update({
    where: { id },
    data: {
      ...(data.description !== undefined && { description: data.description }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
    },
    include: {
      charges: {
        include: { unit: true, payments: true },
      },
    },
  });

  // Also update dueDate on charges if quota dueDate changed
  if (data.dueDate !== undefined) {
    await prisma.charge.updateMany({
      where: { quotaId: id },
      data: { dueDate: data.dueDate },
    });
  }

  return quota as QuotaWithCharges;
}

/**
 * Soft-delete a quota. Only allowed if no charges have any payments.
 * Deletes associated charges and the quota itself.
 */
export async function deleteQuota(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const quota = await prisma.quota.findUniqueOrThrow({
    where: { id },
    include: {
      charges: {
        include: { payments: true },
      },
    },
  });

  // Check if any charge has payments
  const hasPayments = quota.charges.some(
    (c) => c.payments.length > 0,
  );

  if (hasPayments) {
    throw new Error(
      'Cannot delete quota: one or more charges already have payments recorded.',
    );
  }

  // Delete charges first, then the quota
  await prisma.$transaction([
    prisma.charge.deleteMany({ where: { quotaId: id } }),
    prisma.quota.delete({ where: { id } }),
  ]);
}

/**
 * Get the reserve fund balance for a condominium.
 * Sum of paidAmount on charges where the quota type is RESERVE_FUND
 * and the charge status is PAID.
 */
export async function getReserveFundBalance(
  prisma: PrismaClient,
  condominiumId: string,
): Promise<Prisma.Decimal> {
  const result = await prisma.charge.aggregate({
    where: {
      condominiumId,
      status: 'PAID' as ChargeStatus,
      quota: { type: 'RESERVE_FUND' as QuotaType },
    },
    _sum: { paidAmount: true },
  });

  return result._sum.paidAmount ?? new Prisma.Decimal(0);
}

/**
 * Suggest a 10% reserve fund contribution for an ORDINARY fee.
 * Returns the suggested reserve fund amount based on the total amount.
 */
export function suggestReserveFundContribution(
  totalAmount: Prisma.Decimal,
): Prisma.Decimal {
  return new Prisma.Decimal(
    totalAmount.mul(new Prisma.Decimal('0.10')).toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
  );
}
