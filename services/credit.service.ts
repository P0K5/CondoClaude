import { Prisma } from '@prisma/client';
import type { PrismaClient, UnitCreditEntry, CreditSource } from '@prisma/client';
import { registerPayment, getOutstandingCharges } from './payment.service';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreateCreditEntryData {
  condominiumId: string;
  unitId: string;
  amount: number; // must be positive
  source: CreditSource;
  sourceRef?: string;
  notes?: string;
}

// ---------------------------------------------------------------------------
// createCreditEntry
// ---------------------------------------------------------------------------

/**
 * Create a new positive UnitCreditEntry (credit added to a unit).
 * Validates that amount > 0.
 */
export async function createCreditEntry(
  prisma: PrismaClient,
  data: CreateCreditEntryData,
): Promise<UnitCreditEntry> {
  if (data.amount <= 0) {
    throw new Error('Credit amount must be positive.');
  }

  return prisma.unitCreditEntry.create({
    data: {
      condominiumId: data.condominiumId,
      unitId: data.unitId,
      amount: new Prisma.Decimal(data.amount),
      source: data.source,
      sourceRef: data.sourceRef ?? null,
      notes: data.notes ?? null,
    },
  });
}

// ---------------------------------------------------------------------------
// getCreditBalance
// ---------------------------------------------------------------------------

/**
 * Compute the current credit balance for a unit by summing all ledger entries.
 * Positive entries are credits added; negative entries are credits consumed.
 * Returns Decimal(0) if no entries exist.
 */
export async function getCreditBalance(
  prisma: PrismaClient,
  unitId: string,
): Promise<Prisma.Decimal> {
  const result = await prisma.unitCreditEntry.aggregate({
    where: { unitId },
    _sum: { amount: true },
  });

  return result._sum.amount ?? new Prisma.Decimal(0);
}

// ---------------------------------------------------------------------------
// listCreditEntries
// ---------------------------------------------------------------------------

/**
 * Return all UnitCreditEntry records for a unit, ordered by createdAt descending.
 */
export async function listCreditEntries(
  prisma: PrismaClient,
  unitId: string,
): Promise<UnitCreditEntry[]> {
  return prisma.unitCreditEntry.findMany({
    where: { unitId },
    orderBy: { createdAt: 'desc' },
  });
}

// ---------------------------------------------------------------------------
// applyCreditsToUnit
// ---------------------------------------------------------------------------

/**
 * Auto-apply any available credit balance on a unit to its outstanding charges.
 *
 * Steps:
 * 1. Fetch the unit's condominiumId.
 * 2. Check the current credit balance — return early if <= 0.
 * 3. Fetch outstanding charges — return early if none.
 * 4. Compute the amount to apply: min(balance, totalOutstanding).
 * 5. Register a CREDIT payment via registerPayment (handles FIFO allocation).
 * 6. Write a negative UnitCreditEntry to record the consumption.
 */
export async function applyCreditsToUnit(
  prisma: PrismaClient,
  unitId: string,
  registeredById: string,
): Promise<{ paymentsCreated: string[]; creditConsumed: Prisma.Decimal }> {
  const empty = { paymentsCreated: [], creditConsumed: new Prisma.Decimal(0) };

  // 1. Fetch the unit's condominiumId
  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    select: { condominiumId: true },
  });

  if (!unit) {
    throw new Error(`Unit not found: ${unitId}`);
  }

  const { condominiumId } = unit;

  // 2. Get current balance
  const balance = await getCreditBalance(prisma, unitId);

  if (balance.lte(new Prisma.Decimal(0))) {
    return empty;
  }

  // 3. Get outstanding charges
  const outstanding = await getOutstandingCharges(prisma, unitId);

  if (outstanding.length === 0) {
    return empty;
  }

  // 4. Compute amount to apply: min(balance, totalOutstanding)
  const totalOutstanding = outstanding.reduce(
    (sum, charge) => sum.add(charge.amount.sub(charge.paidAmount)),
    new Prisma.Decimal(0),
  );

  const amountToApply = Prisma.Decimal.min(balance, totalOutstanding);

  // 5. Register a CREDIT payment (delegates FIFO allocation to registerPayment)
  const result = await registerPayment(prisma, {
    condominiumId,
    unitId,
    amount: Number(amountToApply),
    method: 'CREDIT',
    paymentDate: new Date(),
    registeredById,
    chargeIds: outstanding.map((c) => c.id),
  });

  // 6. Write a negative UnitCreditEntry to record credit consumption
  await prisma.unitCreditEntry.create({
    data: {
      condominiumId,
      unitId,
      amount: amountToApply.negated(),
      source: 'MANUAL',
      sourceRef: `auto-apply:${result.receiptNumber}`,
      relatedPaymentId: result.paymentIds[0] ?? null,
      notes: 'Auto-applied credit to outstanding charges',
    },
  });

  return {
    paymentsCreated: result.paymentIds,
    creditConsumed: amountToApply,
  };
}
