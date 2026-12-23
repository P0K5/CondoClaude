import type { ChargeKind, Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OwnerForReminder {
  id: string;
  name: string;
  email: string | null;
  locale: string;
  overdueReminderOptOut: boolean;
}

/** Minimal shape `groupOverdueChargesByOwner` needs from an already-OVERDUE
 * charge, as fetched by the overdue-reminders cron. */
export interface ChargeForReminderGrouping {
  id: string;
  amount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  dueDate: Date;
  kind: ChargeKind;
  parentChargeId: string | null;
  quota: { description: string; penaltyEnabled: boolean } | null;
  parentCharge: {
    quota: { description: string; penaltyEnabled: boolean } | null;
  } | null;
  condominiumId: string;
  condominium: { id: string; name: string; address: string | null };
  unit: { currentOwner: OwnerForReminder | null };
}

export interface OwnerReminderGroup {
  owner: OwnerForReminder & { email: string };
  condominiumId: string;
  condominiumName: string;
  condominiumAddress: string | null;
  charges: ChargeForReminderGrouping[];
}

// ---------------------------------------------------------------------------
// shouldSendReminderToday — idempotency predicate
// ---------------------------------------------------------------------------

/**
 * Whether a charge is due a reminder today: it never got one, or its last
 * one was sent on an earlier UTC day than `today`. `today` must already be
 * truncated to the start of the UTC day (same convention as
 * `daily-financial-sweep`), so re-running the cron later the same day never
 * sends a second reminder for the same charge.
 */
export function shouldSendReminderToday(
  lastReminderSentAt: Date | null,
  today: Date,
): boolean {
  if (!lastReminderSentAt) return true;
  return lastReminderSentAt < today;
}

// ---------------------------------------------------------------------------
// groupOverdueChargesByOwner — grouping + opt-out/no-email filtering
// ---------------------------------------------------------------------------

/**
 * Group already-OVERDUE charges by their unit's current owner, dropping any
 * charge whose unit has no current owner, whose owner has no email on file,
 * or whose owner has opted out of overdue-reminder emails
 * (`User.overdueReminderOptOut`). A unit's owner belongs to exactly one
 * condominium (`User.condominiumId`), so grouping by owner id is enough —
 * no separate condominium grouping key is needed.
 */
export function groupOverdueChargesByOwner(
  charges: ChargeForReminderGrouping[],
): OwnerReminderGroup[] {
  const groups = new Map<string, OwnerReminderGroup>();

  for (const charge of charges) {
    const owner = charge.unit.currentOwner;
    if (!owner || !owner.email || owner.overdueReminderOptOut) continue;

    let group = groups.get(owner.id);
    if (!group) {
      group = {
        owner: { ...owner, email: owner.email },
        condominiumId: charge.condominiumId,
        condominiumName: charge.condominium.name,
        condominiumAddress: charge.condominium.address,
        charges: [],
      };
      groups.set(owner.id, group);
    }
    group.charges.push(charge);
  }

  return Array.from(groups.values());
}

// ---------------------------------------------------------------------------
// daysOverdue — pure date arithmetic
// ---------------------------------------------------------------------------

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Number of whole days between `dueDate` and `today` (both UTC-date-only). */
export function daysOverdue(dueDate: Date, today: Date): number {
  return Math.max(
    0,
    Math.round((today.getTime() - dueDate.getTime()) / MS_PER_DAY),
  );
}
