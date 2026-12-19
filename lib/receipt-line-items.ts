import type { ChargeKind, QuotaType } from "@prisma/client";
import {
  describeCharge,
  type ChargeDescriptionTranslator,
  type ChargeForDescription,
} from "./charge-description";

// ---------------------------------------------------------------------------
// Input shapes
// ---------------------------------------------------------------------------

/**
 * Minimal Quota shape this module needs, layered on top of the one
 * `describeCharge` needs (`description`). `type` and `parentQuotaId` are
 * two more fields `Charge.quota: true` already returns for free — no extra
 * `select` needed on top of what `sendReceiptEmail` already fetches.
 */
export interface ReceiptQuota {
  description: string;
  type: QuotaType;
  /** Self-FK: set on a RESERVE_FUND quota, pointing at its ORDINARY sibling. */
  parentQuotaId: string | null;
}

export interface ReceiptChargeInput extends Omit<
  ChargeForDescription,
  "quota"
> {
  kind: ChargeKind;
  quotaId: string | null;
  quota: ReceiptQuota | null;
  dueDate: Date;
}

export interface ReceiptPaymentInput {
  /** The amount actually paid for this charge (may differ from the
   * charge's full amount on a partial payment) — already a plain number. */
  amount: number;
  charge: ReceiptChargeInput;
}

// ---------------------------------------------------------------------------
// Output shape — consumed as-is (pre-grouped, pre-sorted) by PaymentReceipt
// ---------------------------------------------------------------------------

export interface ReceiptLineItemChild {
  label: string;
  amount: string;
}

export interface ReceiptLineItem {
  kind: Extract<ChargeKind, "BUDGET" | "PENALTY" | "ADJUSTMENT">;
  label: string;
  amount: string;
  /** Reserve-fund sub-line(s) nested under their ordinary sibling —
   * BUDGET items only. */
  children?: ReceiptLineItemChild[];
}

function formatEuro(amount: number): string {
  return `€ ${amount.toFixed(2).replace(".", ",")}`;
}

interface InternalItem {
  label: string;
  amount: string;
  dueDate: Date;
}

interface ReserveFundItem extends InternalItem {
  quotaId: string | null;
  parentQuotaId: string | null;
}

interface OrdinaryItem extends InternalItem {
  quotaId: string | null;
}

const byDueDate = (a: InternalItem, b: InternalItem): number =>
  a.dueDate.getTime() - b.dueDate.getTime();

/**
 * Build the grouped, sorted line items for a Payment Receipt (email + PDF)
 * from the raw payments making up a receipt.
 *
 * Per docs/design/epic-7-email-system-templates.md §1: group by
 * `Charge.kind` (`BUDGET` / `PENALTY` / `ADJUSTMENT`), only including a
 * group that has at least one charge, and within `BUDGET` nest a
 * reserve-fund charge as a `children` sub-line directly under the ordinary
 * charge it belongs with — never as its own top-level row, unless no
 * matching ordinary sibling is present in this receipt (see below).
 *
 * The reserve-fund ↔ ordinary link lives on `Quota.parentQuotaId` (the RF
 * quota's self-FK to its ordinary sibling quota) — NOT `Charge.parentChargeId`,
 * which is a different, already-used mechanism for PENALTY/ADJUSTMENT
 * charges pointing at the BUDGET charge they derive from (see issue #60 and
 * `prisma/schema.prisma`). An RF charge is matched to its ordinary sibling
 * when `rfCharge.quota.parentQuotaId === ordinaryCharge.quotaId`.
 *
 * This function only renders labels and amounts (via the shared
 * `describeCharge` helper, so a charge reads the same way here as on every
 * other surface) and ordering — the templates that consume its output do
 * not re-derive any of this grouping themselves.
 */
export function buildReceiptLineItems(
  payments: ReceiptPaymentInput[],
  t: ChargeDescriptionTranslator,
): ReceiptLineItem[] {
  const ordinary: OrdinaryItem[] = [];
  const reserveFund: ReserveFundItem[] = [];
  const penalty: InternalItem[] = [];
  const adjustment: InternalItem[] = [];

  for (const payment of payments) {
    const { charge } = payment;
    const base: InternalItem = {
      label: describeCharge(charge, t),
      amount: formatEuro(payment.amount),
      dueDate: charge.dueDate,
    };

    if (charge.kind === "PENALTY") {
      penalty.push(base);
    } else if (charge.kind === "ADJUSTMENT") {
      adjustment.push(base);
    } else if (charge.quota?.type === "RESERVE_FUND") {
      reserveFund.push({
        ...base,
        quotaId: charge.quotaId,
        parentQuotaId: charge.quota.parentQuotaId,
      });
    } else {
      ordinary.push({ ...base, quotaId: charge.quotaId });
    }
  }

  // Nest each RF charge under its ordinary sibling (matched via
  // Quota.parentQuotaId -> the ordinary charge's quotaId). An RF charge
  // without a matching sibling in THIS receipt (e.g. paid on its own, or
  // the sibling wasn't part of this payment) still has to be rendered —
  // never silently dropped — so it falls back to its own top-level BUDGET
  // row instead.
  const remainingRF = [...reserveFund];
  const budgetItems: (InternalItem & { children?: ReceiptLineItemChild[] })[] =
    ordinary.map((item) => {
      const siblingIndex = remainingRF.findIndex(
        (rf) => rf.parentQuotaId !== null && rf.parentQuotaId === item.quotaId,
      );
      if (siblingIndex === -1) {
        return item;
      }
      const [sibling] = remainingRF.splice(siblingIndex, 1) as [
        ReserveFundItem,
      ];
      return {
        ...item,
        children: [{ label: sibling.label, amount: sibling.amount }],
      };
    });
  budgetItems.push(...remainingRF);

  budgetItems.sort(byDueDate);
  penalty.sort(byDueDate);
  adjustment.sort(byDueDate);

  return [
    ...budgetItems.map((item) => toLineItem("BUDGET", item)),
    ...penalty.map((item) => toLineItem("PENALTY", item)),
    ...adjustment.map((item) => toLineItem("ADJUSTMENT", item)),
  ];
}

function toLineItem(
  kind: ReceiptLineItem["kind"],
  item: InternalItem & { children?: ReceiptLineItemChild[] },
): ReceiptLineItem {
  return {
    kind,
    label: item.label,
    amount: item.amount,
    ...(item.children && item.children.length > 0
      ? { children: item.children }
      : {}),
  };
}
