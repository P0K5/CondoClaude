import type { PrismaClient } from "@prisma/client";

/**
 * Minimal shape `isPenaltyEnabledForCharge` needs from a charge. `quota` is
 * nullable — per `prisma/schema.prisma`, penalty and adjustment charges may
 * not belong to a quota.
 */
export interface ChargeForPenaltyCheck {
  kind: string;
  parentChargeId: string | null;
  quota: { penaltyEnabled: boolean } | null;
}

/**
 * Whether a penalty may be charged against this charge, per the rule
 * `app/api/cron/daily-financial-sweep/route.ts` uses to decide whether to
 * materialize a `PENALTY` charge:
 *
 * - `BUDGET` charges (and the rare `ADJUSTMENT` charge that does carry a
 *   quota): `charge.quota.penaltyEnabled`.
 * - `ADJUSTMENT` charges with no quota (`quotaId` is `null`): walk
 *   `parentChargeId` up to the `BUDGET` charge being adjusted and use ITS
 *   `quota.penaltyEnabled`. No parent to walk to → `true` (the same rare
 *   edge-case fallback the sweep already uses).
 * - Anything else (notably `PENALTY` charges themselves, so a reminder
 *   about an already-applied penalty never implies a second one) → `false`.
 *
 * Kept here instead of duplicated inline so this money-adjacent rule has a
 * single implementation, shared by the daily sweep (deciding whether to
 * create a `PENALTY` charge) and the overdue-reminders cron (deciding
 * whether a reminder email may mention a penalty) — see issue #64's
 * "Update (2026-12-18)".
 */
export async function isPenaltyEnabledForCharge(
  prisma: PrismaClient,
  charge: ChargeForPenaltyCheck,
): Promise<boolean> {
  if (charge.quota) {
    return charge.quota.penaltyEnabled;
  }

  if (charge.kind === "ADJUSTMENT") {
    if (charge.parentChargeId) {
      const parent = await prisma.charge.findUnique({
        where: { id: charge.parentChargeId },
        include: { quota: { select: { penaltyEnabled: true } } },
      });
      return parent?.quota?.penaltyEnabled ?? true; // rare edge case per spec
    }
    return true; // rare edge case per spec
  }

  return false;
}
