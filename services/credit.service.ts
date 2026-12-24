import { Prisma } from "@prisma/client";
import type {
  PrismaClient,
  UnitCreditEntry,
  CreditSource,
} from "@prisma/client";
import { registerPayment, getOutstandingCharges } from "./payment.service";
import {
  sendEmail,
  buildPortalUrl,
  type CreditAppliedEmailData,
} from "./email.service";
import {
  describeCharge,
  type ChargeForDescription,
} from "../lib/charge-description";
import { translate } from "../lib/translate";
import {
  resolveLocale,
  formatEuro,
  monthYearLabel,
} from "../lib/email-notification-format";

/**
 * Send CreditApplied for ONE charge actually paid down by a credit
 * application. Non-blocking: wrapped in try/catch by the caller, must never
 * affect the credit application it describes (which has already committed
 * by the time this runs).
 *
 * PM review (issue #326 / PR #338): a single applyCreditsToUnit() call can
 * FIFO-allocate its credit across MULTIPLE outstanding charges
 * (registerPayment's own `allocations`), but CreditApplied's copy says "we
 * used your credit to pay one of your fees" and visually pairs
 * `creditAmountApplied` with a single `chargeAppliedTo`. Reporting the FULL
 * amount applied next to only the first charge would misstate how much went
 * where whenever more than one charge is covered. So this function takes
 * `amountApplied` as the amount applied to THIS charge specifically (not
 * the total), and the caller (applyCreditsToUnit) sends one of these per
 * allocation rather than one for the whole credit application.
 */
async function notifyCreditApplied(
  prisma: PrismaClient,
  unitId: string,
  amountApplied: Prisma.Decimal,
  remainingBalance: Prisma.Decimal,
  chargeId: string,
): Promise<void> {
  const unit = await prisma.unit.findUniqueOrThrow({
    where: { id: unitId },
    select: {
      condominiumId: true,
      currentOwner: {
        select: { id: true, name: true, email: true, locale: true },
      },
      condominium: { select: { name: true, address: true } },
    },
  });

  const owner = unit.currentOwner;
  if (!owner?.email) return;

  const chargeDetail = await prisma.charge.findUniqueOrThrow({
    where: { id: chargeId },
    select: {
      kind: true,
      dueDate: true,
      quota: { select: { description: true, periodStart: true } },
      parentCharge: { select: { quota: { select: { description: true } } } },
    },
  });

  const locale = resolveLocale(owner.locale);
  const tCharge = await translate.getTranslations({
    locale,
    namespace: "payments.charge",
  });

  const chargeForDescription: ChargeForDescription = {
    kind: chargeDetail.kind,
    quota: chargeDetail.quota
      ? { description: chargeDetail.quota.description }
      : null,
    parentCharge: chargeDetail.parentCharge
      ? {
          quota: chargeDetail.parentCharge.quota
            ? { description: chargeDetail.parentCharge.quota.description }
            : null,
        }
      : null,
  };

  const label = describeCharge(chargeForDescription, tCharge);
  const period = monthYearLabel(
    chargeDetail.quota?.periodStart ?? chargeDetail.dueDate,
    locale,
  );

  const data: CreditAppliedEmailData = {
    recipientName: owner.name,
    condominiumName: unit.condominium.name,
    condominiumAddress: unit.condominium.address || undefined,
    creditAmountApplied: formatEuro(amountApplied),
    chargeAppliedTo: { label, period },
    // Omit entirely when zero, per the template's design spec §11 — never
    // render "€ 0,00".
    remainingCreditBalance: remainingBalance.greaterThan(0)
      ? formatEuro(remainingBalance)
      : undefined,
    portalUrl: buildPortalUrl(locale, "/financial/payments"),
  };

  await sendEmail(prisma, {
    to: owner.email,
    template: "CREDIT_APPLIED",
    locale,
    condominiumId: unit.condominiumId,
    recipientId: owner.id,
    data,
  });
}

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
    throw new Error("Credit amount must be positive.");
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
    orderBy: { createdAt: "desc" },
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
    method: "CREDIT",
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
      source: "MANUAL",
      sourceRef: `auto-apply:${result.receiptNumber}`,
      relatedPaymentId: result.paymentIds[0] ?? null,
      notes: "Auto-applied credit to outstanding charges",
    },
  });

  // Notify the owner — non-blocking: a failure here must never roll back or
  // affect the credit application above, which has already committed. One
  // email per charge actually covered (registerPayment's own FIFO
  // `allocations`, same data already used for the Payment rows above),
  // each reporting only the amount applied to THAT charge — see
  // notifyCreditApplied's docstring for why a single email naming only one
  // charge would misstate the amount whenever more than one charge is
  // covered. Each allocation is notified independently so one failure never
  // suppresses the others.
  for (const allocation of result.allocations) {
    await notifyCreditApplied(
      prisma,
      unitId,
      allocation.allocated,
      balance.sub(amountToApply),
      allocation.chargeId,
    ).catch((err) => {
      console.error(
        `[credit.service] notifyCreditApplied failed for unit ${unitId} charge ${allocation.chargeId}:`,
        err,
      );
    });
  }

  return {
    paymentsCreated: result.paymentIds,
    creditConsumed: amountToApply,
  };
}
