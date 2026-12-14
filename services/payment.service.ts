import { Prisma } from "@prisma/client";
import type {
  PrismaClient,
  PaymentMethod,
  ChargeStatus,
  AuditAction,
} from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChargeForAllocation {
  id: string;
  amount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  status: ChargeStatus;
  dueDate: Date;
}

export interface AllocationEntry {
  chargeId: string;
  allocated: Prisma.Decimal;
  newStatus: ChargeStatus;
}

export interface RegisterPaymentData {
  condominiumId: string;
  unitId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  paymentDate: Date;
  registeredById: string;
  chargeIds: string[];
  notes?: string | null;
}

export interface PaymentFilter {
  unitId?: string;
  method?: PaymentMethod;
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export type PaymentWithDetails = Prisma.PaymentGetPayload<{
  include: {
    charge: { include: { quota: true } };
    unit: { include: { currentOwner: true } };
    registeredBy: true;
  };
}>;

/**
 * A payment with just its charge/quota included — the shape returned when
 * listing every payment that shares a receipt number (no unit/registeredBy).
 * `charge.parentCharge.quota` lets quota-less charges (penalty/adjustment)
 * fall back to a meaningful description — see `lib/charge-description.ts`.
 */
export type PaymentWithCharge = Prisma.PaymentGetPayload<{
  include: {
    charge: {
      include: {
        quota: true;
        parentCharge: { include: { quota: { select: { description: true } } } };
      };
    };
  };
}>;

export interface PaginatedPayments {
  payments: PaymentWithDetails[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface RegisterPaymentResult {
  receiptNumber: string;
  paymentIds: string[];
  allocations: AllocationEntry[];
  overpaymentAmount: Prisma.Decimal;
  isCreditPayment: boolean;
}

/**
 * PaymentWithDetails with every Decimal field — on the payment itself, its
 * charge (and the charge's quota, if any), and its unit — converted to a
 * plain number, for passing across the server→client component boundary.
 */
export type SerializedPaymentWithDetails = Omit<
  PaymentWithDetails,
  "amount" | "charge" | "unit"
> & {
  amount: number;
  charge: Omit<
    PaymentWithDetails["charge"],
    "amount" | "paidAmount" | "quota"
  > & {
    amount: number;
    paidAmount: number;
    quota:
      | (Omit<
          NonNullable<PaymentWithDetails["charge"]["quota"]>,
          "totalAmount"
        > & { totalAmount: number })
      | null;
  };
  unit: Omit<PaymentWithDetails["unit"], "permilage" | "area"> & {
    permilage: number;
    area: number | null;
  };
};

export interface SerializedPaginatedPayments {
  payments: SerializedPaymentWithDetails[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * PaymentWithCharge with the payment's and its charge's Decimal fields
 * (and the charge's quota and parentCharge, if any) converted to plain
 * numbers, for passing across the server→client component boundary.
 */
export type SerializedPaymentWithCharge = Omit<
  PaymentWithCharge,
  "amount" | "charge"
> & {
  amount: number;
  charge: Omit<
    PaymentWithCharge["charge"],
    "amount" | "paidAmount" | "quota" | "parentCharge"
  > & {
    amount: number;
    paidAmount: number;
    quota:
      | (Omit<
          NonNullable<PaymentWithCharge["charge"]["quota"]>,
          "totalAmount"
        > & { totalAmount: number })
      | null;
    parentCharge:
      | (Omit<
          NonNullable<PaymentWithCharge["charge"]["parentCharge"]>,
          "amount" | "paidAmount"
        > & { amount: number; paidAmount: number })
      | null;
  };
};

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

/**
 * Serialize a PaymentWithDetails for the server→client boundary.
 * Converts Decimal fields on the payment, its charge/quota and its unit to
 * plain numbers.
 */
export function serializePaymentWithDetails(
  payment: PaymentWithDetails,
): SerializedPaymentWithDetails {
  return {
    ...payment,
    amount: Number(payment.amount),
    charge: {
      ...payment.charge,
      amount: Number(payment.charge.amount),
      paidAmount: Number(payment.charge.paidAmount),
      quota: payment.charge.quota
        ? {
            ...payment.charge.quota,
            totalAmount: Number(payment.charge.quota.totalAmount),
          }
        : null,
    },
    unit: {
      ...payment.unit,
      permilage: Number(payment.unit.permilage),
      area: payment.unit.area != null ? Number(payment.unit.area) : null,
    },
  };
}

/**
 * Serialize a PaymentWithCharge for the server→client boundary.
 * Converts Decimal fields on the payment and its charge/quota/parentCharge
 * to plain numbers.
 */
export function serializePaymentWithCharge(
  payment: PaymentWithCharge,
): SerializedPaymentWithCharge {
  return {
    ...payment,
    amount: Number(payment.amount),
    charge: {
      ...payment.charge,
      amount: Number(payment.charge.amount),
      paidAmount: Number(payment.charge.paidAmount),
      quota: payment.charge.quota
        ? {
            ...payment.charge.quota,
            totalAmount: Number(payment.charge.quota.totalAmount),
          }
        : null,
      parentCharge: payment.charge.parentCharge
        ? {
            ...payment.charge.parentCharge,
            amount: Number(payment.charge.parentCharge.amount),
            paidAmount: Number(payment.charge.parentCharge.paidAmount),
          }
        : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Compute the new ChargeStatus after receiving `newlyPaid` additional payment
 * on top of `existingPaid` for a charge with total `chargeAmount`.
 */
function computeChargeStatus(
  chargeAmount: Prisma.Decimal,
  existingPaid: Prisma.Decimal,
  newlyPaid: Prisma.Decimal,
): ChargeStatus {
  const total = existingPaid.add(newlyPaid);
  if (total.gte(chargeAmount)) return "PAID";
  if (total.gt(new Prisma.Decimal(0))) return "PARTIAL";
  return "PENDING";
}

// ---------------------------------------------------------------------------
// allocatePayment — pure function, no DB calls
// ---------------------------------------------------------------------------

/**
 * Apply `amount` to `charges` using FIFO order (oldest dueDate first).
 * Caps each charge allocation at the outstanding balance.
 * Returns allocation entries and the overpayment remainder (if any).
 */
export function allocatePayment(
  amount: Prisma.Decimal,
  charges: ChargeForAllocation[],
): { allocations: AllocationEntry[]; overpayment: Prisma.Decimal } {
  if (amount.lte(new Prisma.Decimal(0))) {
    return { allocations: [], overpayment: new Prisma.Decimal(0) };
  }

  // Sort FIFO: oldest due date first
  const sorted = [...charges].sort(
    (a, b) => a.dueDate.getTime() - b.dueDate.getTime(),
  );

  let remaining = amount;
  const allocations: AllocationEntry[] = [];

  for (const charge of sorted) {
    if (remaining.lte(new Prisma.Decimal(0))) break;

    const outstanding = charge.amount.sub(charge.paidAmount);
    if (outstanding.lte(new Prisma.Decimal(0))) continue; // already fully paid

    const allocated = remaining.gte(outstanding) ? outstanding : remaining;
    remaining = remaining.sub(allocated);

    const newStatus = computeChargeStatus(
      charge.amount,
      charge.paidAmount,
      allocated,
    );

    allocations.push({ chargeId: charge.id, allocated, newStatus });
  }

  return { allocations, overpayment: remaining };
}

// ---------------------------------------------------------------------------
// Receipt number generation (atomic, inside a transaction)
// ---------------------------------------------------------------------------

/**
 * Atomically generate the next receipt number for (condominiumId, year).
 * Uses a raw UPDATE...RETURNING to lock the row without needing SELECT FOR UPDATE.
 * If no ReceiptSequence row exists yet, inserts one first (upsert).
 *
 * MUST be called inside a Prisma interactive transaction.
 */
async function generateReceiptNumber(
  tx: Omit<
    PrismaClient,
    "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
  >,
  condominiumId: string,
  year: number,
): Promise<string> {
  // Try atomic UPDATE first (fast path for existing row)
  const updated = await tx.$queryRaw<[{ lastNumber: number }]>`
    UPDATE "ReceiptSequence"
    SET "lastNumber" = "lastNumber" + 1
    WHERE "condominiumId" = ${condominiumId} AND "year" = ${year}
    RETURNING "lastNumber"
  `;

  let lastNumber: number;

  if (updated.length > 0) {
    lastNumber = Number(updated[0].lastNumber);
  } else {
    // Row doesn't exist yet — insert with lastNumber = 1 (first receipt of the year)
    const inserted = await tx.$queryRaw<[{ lastNumber: number }]>`
      INSERT INTO "ReceiptSequence" ("id", "condominiumId", "year", "lastNumber")
      VALUES (gen_random_uuid(), ${condominiumId}, ${year}, 1)
      ON CONFLICT ("condominiumId", "year") DO UPDATE
        SET "lastNumber" = "ReceiptSequence"."lastNumber" + 1
      RETURNING "lastNumber"
    `;
    lastNumber = Number(inserted[0].lastNumber);
  }

  return `REC-${year}-${String(lastNumber).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------
// registerPayment — transactional
// ---------------------------------------------------------------------------

/**
 * Register a payment atomically:
 * 1. Fetch outstanding charges for the unit (specified in chargeIds)
 * 2. Generate a sequential receipt number
 * 3. Run FIFO allocation
 * 4. Create one Payment record per allocated charge (all share the same receiptNumber)
 * 5. Update each Charge's paidAmount and status
 * 6. Write one AuditLog entry
 *
 * All operations run inside a single Prisma transaction.
 */
export async function registerPayment(
  prisma: PrismaClient,
  data: RegisterPaymentData,
): Promise<RegisterPaymentResult> {
  const isCreditPayment = data.method === "CREDIT";

  const result = await prisma.$transaction(async (tx) => {
    const amount = new Prisma.Decimal(data.amount);
    const year = data.paymentDate.getFullYear();

    // 1. Fetch charges
    const charges = await tx.charge.findMany({
      where: {
        id: { in: data.chargeIds },
        unitId: data.unitId,
        condominiumId: data.condominiumId,
      },
      orderBy: { dueDate: "asc" },
    });

    if (charges.length === 0) {
      throw new Error("No matching charges found for the given chargeIds.");
    }

    // 2. Generate receipt number (atomic).
    // CREDIT payments use a lightweight CRED- prefix instead of the REC- sequence
    // so the ReceiptSequence table is not incremented for internal credit applications.
    const receiptNumber = isCreditPayment
      ? `CRED-${data.condominiumId.slice(0, 8)}-${Date.now()}`
      : await generateReceiptNumber(tx, data.condominiumId, year);

    // 3. FIFO allocation
    const { allocations, overpayment } = allocatePayment(amount, charges);

    if (allocations.length === 0) {
      throw new Error("All selected charges are already fully paid.");
    }

    // 4. Create Payment records (one per allocation)
    const paymentIds: string[] = [];
    for (const allocation of allocations) {
      const payment = await tx.payment.create({
        data: {
          condominiumId: data.condominiumId,
          chargeId: allocation.chargeId,
          unitId: data.unitId,
          amount: allocation.allocated,
          method: data.method,
          reference: data.reference ?? null,
          paymentDate: data.paymentDate,
          registeredById: data.registeredById,
          receiptNumber,
          notes: data.notes ?? null,
        },
      });
      paymentIds.push(payment.id);
    }

    // 5. Update each Charge's paidAmount and status
    for (const allocation of allocations) {
      const charge = charges.find((c) => c.id === allocation.chargeId)!;
      const newPaidAmount = charge.paidAmount.add(allocation.allocated);
      await tx.charge.update({
        where: { id: allocation.chargeId },
        data: {
          paidAmount: newPaidAmount,
          status: allocation.newStatus,
          paidAt:
            allocation.newStatus === "PAID" ? data.paymentDate : undefined,
        },
      });
    }

    // 6. Write AuditLog entry
    await tx.auditLog.create({
      data: {
        action: (isCreditPayment
          ? "CREDIT_APPLIED"
          : "PAYMENT_REGISTERED") as AuditAction,
        entityType: "Payment",
        entityId: receiptNumber,
        userId: data.registeredById,
        condominiumId: data.condominiumId,
        details: {
          receiptNumber,
          amount: data.amount,
          method: data.method,
          unitId: data.unitId,
          chargeIds: data.chargeIds,
          allocations: allocations.map((a) => ({
            chargeId: a.chargeId,
            allocated: a.allocated.toFixed(2),
            newStatus: a.newStatus,
          })),
          overpayment: overpayment.toFixed(2),
          paymentIds,
        },
      },
    });

    return {
      receiptNumber,
      paymentIds,
      allocations,
      overpaymentAmount: overpayment,
      isCreditPayment,
    };
  });

  // Auto-apply any available unit credit after a regular payment lands.
  // Uses dynamic import to avoid a circular dependency (credit.service imports payment.service).
  // Non-fatal: credit application failure must not roll back the payment.
  if (!isCreditPayment) {
    try {
      const { applyCreditsToUnit } = await import("./credit.service");
      await applyCreditsToUnit(prisma, data.unitId, data.registeredById);
    } catch {
      // Fail silently — the credit can be applied manually later.
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// getOutstandingCharges
// ---------------------------------------------------------------------------

/**
 * Return all charges for a unit that are not fully paid
 * (status PENDING, PARTIAL, or OVERDUE), ordered by dueDate ascending.
 */
export async function getOutstandingCharges(
  prisma: PrismaClient,
  unitId: string,
): Promise<ChargeForAllocation[]> {
  const charges = await prisma.charge.findMany({
    where: {
      unitId,
      status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
    },
    orderBy: { dueDate: "asc" },
    select: {
      id: true,
      amount: true,
      paidAmount: true,
      status: true,
      dueDate: true,
    },
  });

  return charges.map((c) => ({
    id: c.id,
    amount: c.amount,
    paidAmount: c.paidAmount,
    status: c.status,
    dueDate: c.dueDate,
  }));
}

// ---------------------------------------------------------------------------
// getPayments
// ---------------------------------------------------------------------------

/**
 * Return paginated payments for a condominium with optional filtering.
 */
export async function getPayments(
  prisma: PrismaClient,
  condominiumId: string,
  filters: PaymentFilter = {},
  pagination: PaginationParams = {},
): Promise<PaginatedPayments> {
  const page = Math.max(1, pagination.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, pagination.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.PaymentWhereInput = { condominiumId };

  if (filters.unitId) {
    where.unitId = filters.unitId;
  }

  if (filters.method) {
    where.method = filters.method;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.paymentDate = {
      ...(filters.dateFrom && { gte: filters.dateFrom }),
      ...(filters.dateTo && { lte: filters.dateTo }),
    };
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.OR = [
      { receiptNumber: { contains: term, mode: "insensitive" } },
      { reference: { contains: term, mode: "insensitive" } },
      { notes: { contains: term, mode: "insensitive" } },
      {
        unit: {
          currentOwner: { name: { contains: term, mode: "insensitive" } },
        },
      },
    ];
  }

  const [payments, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      include: {
        charge: { include: { quota: true } },
        unit: { include: { currentOwner: true } },
        registeredBy: true,
      },
      orderBy: { paymentDate: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    payments: payments as PaymentWithDetails[],
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// getPaymentById
// ---------------------------------------------------------------------------

/**
 * Return a single payment with all related data, or null if not found.
 */
export async function getPaymentById(
  prisma: PrismaClient,
  id: string,
): Promise<PaymentWithDetails | null> {
  return prisma.payment.findUnique({
    where: { id },
    include: {
      charge: { include: { quota: true } },
      unit: { include: { currentOwner: true } },
      registeredBy: true,
    },
  }) as Promise<PaymentWithDetails | null>;
}
