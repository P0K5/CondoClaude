import { Prisma } from "@prisma/client";
import type {
  PrismaClient,
  QuotaType,
  DistributionMethod,
  ChargeStatus,
  QuotaStatus,
  ChargeKind,
} from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface QuotaFilter {
  type?: QuotaType;
  distributionMethod?: DistributionMethod;
  budgetId?: string;
  status?: QuotaStatus;
  search?: string;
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
      include: { unit: { include: { currentOwner: true } }; payments: true };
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
  status: QuotaStatus;
  budgetId: string | null;
  parentQuotaId: string | null;
  penaltyEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  collectedAmount: Prisma.Decimal;
  chargeCount: number;
}

/**
 * QuotaWithProgress with Decimal fields converted to plain numbers, for
 * passing across the server→client component boundary.
 */
export type SerializedQuotaWithProgress = Omit<
  QuotaWithProgress,
  "totalAmount" | "collectedAmount"
> & {
  totalAmount: number;
  collectedAmount: number;
};

export interface SerializedPaginatedQuotas {
  quotas: SerializedQuotaWithProgress[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * A payment within a charge of `QuotaWithCharges`, with its Decimal `amount`
 * converted to a plain number.
 */
export type SerializedChargePayment = Omit<
  QuotaWithCharges["charges"][number]["payments"][number],
  "amount"
> & {
  amount: number;
};

/**
 * A charge within `QuotaWithCharges`, with its own Decimal fields, its
 * nested unit's Decimal fields and its nested payments' Decimal fields
 * converted to plain numbers.
 */
export type SerializedChargeWithUnit = Omit<
  QuotaWithCharges["charges"][number],
  "amount" | "paidAmount" | "unit" | "payments"
> & {
  amount: number;
  paidAmount: number;
  unit: Omit<
    QuotaWithCharges["charges"][number]["unit"],
    "permilage" | "area"
  > & {
    permilage: number;
    area: number | null;
  };
  payments: SerializedChargePayment[];
};

/**
 * QuotaWithCharges with Decimal fields converted to plain numbers on the
 * quota itself and on every nested charge/unit, for passing across the
 * server→client component boundary.
 */
export type SerializedQuotaWithCharges = Omit<
  QuotaWithCharges,
  "totalAmount" | "charges"
> & {
  totalAmount: number;
  charges: SerializedChargeWithUnit[];
};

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
  budgetId?: string;
  parentQuotaId?: string;
  penaltyEnabled?: boolean;
  customDistribution?: CustomDistributionEntry[];
}

export interface UpdateQuotaData {
  description?: string;
  dueDate?: Date;
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

/**
 * Convert a charge's Decimal `amount`/`paidAmount` fields to plain numbers.
 * Shared by `serializeQuotaWithCharges` and any view that projects a
 * narrower set of charge fields (e.g. the related penalty/adjustment
 * charges on the fee detail page), so money fields never diverge in format
 * between serializers.
 */
export function serializeChargeAmounts<
  T extends { amount: Prisma.Decimal; paidAmount: Prisma.Decimal },
>(
  charge: T,
): Omit<T, "amount" | "paidAmount"> & {
  amount: number;
  paidAmount: number;
} {
  return {
    ...charge,
    amount: Number(charge.amount),
    paidAmount: Number(charge.paidAmount),
  };
}

/**
 * Serialize a QuotaWithProgress for the server→client boundary.
 * Converts Decimal fields (totalAmount, collectedAmount) to plain numbers.
 */
export function serializeQuotaWithProgress(
  quota: QuotaWithProgress,
): SerializedQuotaWithProgress {
  return {
    ...quota,
    totalAmount: Number(quota.totalAmount),
    collectedAmount: Number(quota.collectedAmount),
  };
}

/**
 * Serialize a QuotaWithCharges for the server→client boundary.
 * Converts Decimal fields on the quota and on every nested charge/unit
 * (amount, paidAmount, permilage, area) to plain numbers.
 */
export function serializeQuotaWithCharges(
  quota: QuotaWithCharges,
): SerializedQuotaWithCharges {
  return {
    ...quota,
    totalAmount: Number(quota.totalAmount),
    charges: quota.charges.map((charge) => ({
      ...serializeChargeAmounts(charge),
      unit: {
        ...charge.unit,
        permilage: Number(charge.unit.permilage),
        area: charge.unit.area != null ? Number(charge.unit.area) : null,
      },
      payments: charge.payments.map((payment) => ({
        ...payment,
        amount: Number(payment.amount),
      })),
    })),
  };
}

// ---------------------------------------------------------------------------
// Distribution calculation engine
// ---------------------------------------------------------------------------

/**
 * Calculate how a total amount should be distributed across units.
 *
 * Three methods:
 * - BY_PERMILAGE: Proportional to each unit's permilage. Rounding remainder
 *   assigned to the unit with the largest permilage.
 * - EQUAL: Divide equally among all units. Remainder to largest permilage unit.
 * - CUSTOM: Caller provides exact amounts per unit. Validates sum matches total.
 *
 * ALL arithmetic uses Prisma.Decimal — never JavaScript number for money.
 */
export function calculateDistribution(
  totalAmount: Prisma.Decimal,
  method: DistributionMethod,
  units: Array<{ id: string; permilage: Prisma.Decimal }>,
  customDistribution?: CustomDistributionEntry[],
): UnitDistribution[] {
  if (units.length === 0) {
    throw new Error("No units provided for distribution.");
  }

  switch (method) {
    case "BY_PERMILAGE":
      return distributeByPermilage(totalAmount, units);
    case "EQUAL":
      return distributeEqual(totalAmount, units);
    case "CUSTOM":
      return distributeCustom(totalAmount, units, customDistribution);
    default:
      throw new Error(`Unknown distribution method: ${method}`);
  }
}

function distributeByPermilage(
  totalAmount: Prisma.Decimal,
  units: Array<{ id: string; permilage: Prisma.Decimal }>,
): UnitDistribution[] {
  const totalPermilage = units.reduce(
    (sum, u) => sum.add(u.permilage),
    new Prisma.Decimal(0),
  );

  if (totalPermilage.isZero()) {
    throw new Error(
      "Total permilage is zero — cannot distribute by permilage.",
    );
  }

  // Calculate raw amounts (unrounded) and rounded amounts
  const results: Array<{
    unitId: string;
    permilage: Prisma.Decimal;
    rawAmount: Prisma.Decimal;
    roundedAmount: Prisma.Decimal;
  }> = units.map((u) => {
    const rawAmount = totalAmount.mul(u.permilage).div(totalPermilage);
    // Round to 2 decimal places (floor to avoid over-allocation)
    const roundedAmount = new Prisma.Decimal(
      rawAmount.toFixed(2, Prisma.Decimal.ROUND_DOWN),
    );
    return {
      unitId: u.id,
      permilage: u.permilage,
      rawAmount,
      roundedAmount,
    };
  });

  // Calculate remainder
  const allocatedSum = results.reduce(
    (sum, r) => sum.add(r.roundedAmount),
    new Prisma.Decimal(0),
  );
  const remainder = totalAmount.sub(allocatedSum);

  // Find unit with largest permilage to receive the remainder
  const largestPermilageUnit = results.reduce((max, r) =>
    r.permilage.greaterThan(max.permilage) ? r : max,
  );

  return results.map((r) => {
    const isLargest = r.unitId === largestPermilageUnit.unitId;
    const finalAmount = isLargest
      ? r.roundedAmount.add(remainder)
      : r.roundedAmount;
    const roundingAdj = isLargest ? remainder : new Prisma.Decimal(0);

    return {
      unitId: r.unitId,
      amount: finalAmount,
      roundingAdjustment: roundingAdj,
    };
  });
}

function distributeEqual(
  totalAmount: Prisma.Decimal,
  units: Array<{ id: string; permilage: Prisma.Decimal }>,
): UnitDistribution[] {
  const count = new Prisma.Decimal(units.length);
  const rawPerUnit = totalAmount.div(count);
  const roundedPerUnit = new Prisma.Decimal(
    rawPerUnit.toFixed(2, Prisma.Decimal.ROUND_DOWN),
  );

  const allocatedSum = roundedPerUnit.mul(count);
  const remainder = totalAmount.sub(allocatedSum);

  // Find unit with largest permilage
  const largestPermilageUnit = units.reduce((max, u) =>
    u.permilage.greaterThan(max.permilage) ? u : max,
  );

  return units.map((u) => {
    const isLargest = u.id === largestPermilageUnit.id;
    const finalAmount = isLargest
      ? roundedPerUnit.add(remainder)
      : roundedPerUnit;
    const roundingAdj = isLargest ? remainder : new Prisma.Decimal(0);

    return {
      unitId: u.id,
      amount: finalAmount,
      roundingAdjustment: roundingAdj,
    };
  });
}

function distributeCustom(
  totalAmount: Prisma.Decimal,
  units: Array<{ id: string; permilage: Prisma.Decimal }>,
  customDistribution?: CustomDistributionEntry[],
): UnitDistribution[] {
  if (!customDistribution || customDistribution.length === 0) {
    throw new Error(
      "Custom distribution requires a list of { unitId, amount } entries.",
    );
  }

  const unitIdSet = new Set(units.map((u) => u.id));

  // Validate all entries reference valid units
  for (const entry of customDistribution) {
    if (!unitIdSet.has(entry.unitId)) {
      throw new Error(
        `Unit "${entry.unitId}" is not in the provided unit list.`,
      );
    }
  }

  // Validate sum matches totalAmount exactly
  const customSum = customDistribution.reduce(
    (sum, entry) => sum.add(new Prisma.Decimal(entry.amount)),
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
 * Create a Quota and its Charges in a single Prisma transaction.
 * Only active units (isActive: true) receive charges.
 */
export async function createQuotaWithCharges(
  prisma: PrismaClient,
  data: CreateQuotaWithChargesData,
): Promise<QuotaWithCharges> {
  // Fetch active units for the condominium
  const activeUnits = await prisma.unit.findMany({
    where: { condominiumId: data.condominiumId, isActive: true },
    select: { id: true, permilage: true },
    orderBy: { identifier: "asc" },
  });

  if (activeUnits.length === 0) {
    throw new Error("No active units found in this condominium.");
  }

  const totalAmountDecimal = new Prisma.Decimal(data.totalAmount);

  // Calculate distribution
  const distribution = calculateDistribution(
    totalAmountDecimal,
    data.distributionMethod,
    activeUnits.map((u) => ({ id: u.id, permilage: u.permilage })),
    data.customDistribution,
  );

  // Execute in transaction
  const quota = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const createdQuota = await tx.quota.create({
        data: {
          condominiumId: data.condominiumId,
          type: data.type,
          description: data.description,
          totalAmount: totalAmountDecimal,
          distributionMethod: data.distributionMethod,
          periodStart: data.periodStart,
          periodEnd: data.periodEnd,
          dueDate: data.dueDate,
          budgetId: data.budgetId ?? null,
          parentQuotaId: data.parentQuotaId ?? null,
          penaltyEnabled: data.penaltyEnabled ?? false,
        },
      });

      // Create charges for each unit
      await tx.charge.createMany({
        data: distribution.map((d) => ({
          condominiumId: data.condominiumId,
          quotaId: createdQuota.id,
          unitId: d.unitId,
          amount: d.amount,
          status: "PENDING" as ChargeStatus,
          kind: "BUDGET" as ChargeKind,
          paidAmount: new Prisma.Decimal(0),
          dueDate: data.dueDate,
        })),
      });

      // Return the quota with charges included
      return tx.quota.findUniqueOrThrow({
        where: { id: createdQuota.id },
        include: {
          charges: {
            include: {
              unit: { include: { currentOwner: true } },
              payments: true,
            },
          },
        },
      });
    },
  );

  return quota as QuotaWithCharges;
}

/**
 * Paginated list of quotas with collection progress (collected/total) per quota.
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

  if (filters.budgetId !== undefined) {
    where.budgetId = filters.budgetId;
  }

  if (filters.status !== undefined) {
    where.status = filters.status;
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.description = { contains: term, mode: "insensitive" };
  }

  const [quotas, total] = await prisma.$transaction([
    prisma.quota.findMany({
      where,
      include: {
        charges: {
          select: { paidAmount: true },
        },
      },
      orderBy: { createdAt: "desc" },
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
      status: q.status,
      budgetId: q.budgetId,
      parentQuotaId: q.parentQuotaId,
      penaltyEnabled: q.penaltyEnabled,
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
 * Get a single quota by ID with all charges and payment summaries.
 */
export async function getQuotaById(
  prisma: PrismaClient,
  id: string,
): Promise<QuotaWithCharges | null> {
  return prisma.quota.findUnique({
    where: { id },
    include: {
      charges: {
        include: { unit: { include: { currentOwner: true } }, payments: true },
      },
    },
  }) as Promise<QuotaWithCharges | null>;
}

/**
 * Update a quota. Only description and dueDate are editable.
 * Blocks totalAmount/distributionMethod changes if any charge has payments.
 */
export async function updateQuota(
  prisma: PrismaClient,
  id: string,
  data: UpdateQuotaData,
): Promise<QuotaWithCharges> {
  const quota = await prisma.quota.findUniqueOrThrow({
    where: { id },
    include: { charges: { include: { payments: true } } },
  });

  if (quota.status === "SUPERSEDED") {
    throw new Error("Cannot update a superseded quota.");
  }

  // Check if any charge has payments (for defensive validation)
  const hasPayments = quota.charges.some((c) => c.payments.length > 0);
  if (hasPayments) {
    // Only allow description and dueDate changes — no structural changes
    // (totalAmount and distributionMethod are not in UpdateQuotaData,
    //  but we guard defensively here)
  }

  const updated = await prisma.quota.update({
    where: { id },
    data: {
      ...(data.description !== undefined && { description: data.description }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
    },
    include: {
      charges: {
        include: { unit: { include: { currentOwner: true } }, payments: true },
      },
    },
  });

  // If dueDate changed, also update dueDate on all charges that are still PENDING
  if (data.dueDate !== undefined) {
    await prisma.charge.updateMany({
      where: { quotaId: id, status: "PENDING" },
      data: { dueDate: data.dueDate },
    });
  }

  return updated as QuotaWithCharges;
}

/**
 * Soft-delete a quota. Only allowed if no charges have payments.
 * Deletes the quota and all its charges (hard delete since no soft-delete field
 * exists on the Quota model — uses transaction to delete charges first).
 */
export async function deleteQuota(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const quota = await prisma.quota.findUniqueOrThrow({
    where: { id },
    include: { charges: { include: { payments: true } } },
  });

  if (quota.status === "SUPERSEDED") {
    throw new Error("Cannot delete a superseded quota.");
  }

  const hasPayments = quota.charges.some((c) => c.payments.length > 0);
  if (hasPayments) {
    throw new Error(
      "Cannot delete this quota because one or more charges already have payments.",
    );
  }

  await prisma.$transaction([
    prisma.charge.deleteMany({ where: { quotaId: id } }),
    prisma.quota.delete({ where: { id } }),
  ]);
}

/**
 * Get the reserve fund balance for a condominium.
 * Sum of paidAmount on charges that belong to RESERVE_FUND quotas
 * and have status PAID.
 */
export async function getReserveFundBalance(
  prisma: PrismaClient,
  condominiumId: string,
): Promise<Prisma.Decimal> {
  const result = await prisma.charge.aggregate({
    where: {
      condominiumId,
      status: "PAID",
      quota: { type: "RESERVE_FUND" },
    },
    _sum: { paidAmount: true },
  });

  return result._sum.paidAmount ?? new Prisma.Decimal(0);
}

/**
 * Get the suggested reserve fund contribution (10% of a given amount).
 * Useful when creating ORDINARY fees to suggest the reserve fund portion.
 */
export function getSuggestedReserveFundContribution(
  amount: Prisma.Decimal,
  percentage: Prisma.Decimal,
): Prisma.Decimal {
  return new Prisma.Decimal(
    amount
      .mul(percentage)
      .div(new Prisma.Decimal(100))
      .toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
  );
}

/**
 * Get all quotas for a given budget.
 */
export async function getQuotasByBudget(
  prisma: PrismaClient,
  budgetId: string,
): Promise<QuotaWithCharges[]> {
  const quotas = await prisma.quota.findMany({
    where: { budgetId },
    include: {
      charges: {
        include: { unit: { include: { currentOwner: true } }, payments: true },
      },
    },
  });
  return quotas as QuotaWithCharges[];
}

/**
 * Mark quotas as SUPERSEDED. Used by budget revision.
 * Only updates quotas that are currently ACTIVE.
 */
export async function supersedeQuotas(
  prisma:
    | PrismaClient
    | Omit<
        PrismaClient,
        | "$connect"
        | "$disconnect"
        | "$on"
        | "$transaction"
        | "$use"
        | "$extends"
      >,
  quotaIds: string[],
): Promise<void> {
  await prisma.quota.updateMany({
    where: { id: { in: quotaIds }, status: "ACTIVE" },
    data: { status: "SUPERSEDED" },
  });
}

/**
 * Compute per-unit reserve fund charge amounts given parent charge amounts and a percentage.
 * Does NOT use the distribution engine — each unit's RF amount is a simple percentage of its
 * parent charge. Rounds DOWN to 2dp per unit; remainder absorbed by the unit with the largest
 * permilage.
 */
export function computeReserveFundCharges(
  parentCharges: Array<{
    unitId: string;
    amount: Prisma.Decimal;
    permilage: Prisma.Decimal;
  }>,
  rfPercentage: Prisma.Decimal,
): Array<{ unitId: string; amount: Prisma.Decimal }> {
  if (parentCharges.length === 0) {
    return [];
  }

  // Compute raw RF amount per unit and round DOWN to 2dp
  const rounded = parentCharges.map((pc) => {
    const rawRf = pc.amount.mul(rfPercentage).div(100);
    const roundedRf = new Prisma.Decimal(
      rawRf.toFixed(2, Prisma.Decimal.ROUND_DOWN),
    );
    return { unitId: pc.unitId, amount: roundedRf, permilage: pc.permilage };
  });

  // Compute expected total (sum of raw RF amounts) vs. sum of rounded amounts
  const totalExpected = parentCharges.reduce(
    (sum, pc) => sum.add(pc.amount.mul(rfPercentage).div(100)),
    new Prisma.Decimal(0),
  );
  const totalRounded = rounded.reduce(
    (sum, r) => sum.add(r.amount),
    new Prisma.Decimal(0),
  );
  const remainder = new Prisma.Decimal(
    totalExpected.sub(totalRounded).toFixed(2, Prisma.Decimal.ROUND_DOWN),
  );

  // Add remainder to the unit with the largest permilage
  const largestPermilageUnit = rounded.reduce((max, r) =>
    r.permilage.greaterThan(max.permilage) ? r : max,
  );

  return rounded.map((r) => ({
    unitId: r.unitId,
    amount:
      r.unitId === largestPermilageUnit.unitId
        ? r.amount.add(remainder)
        : r.amount,
  }));
}
