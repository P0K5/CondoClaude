/**
 * Pure helpers for the monthly-summary cron (#64): the previous-month date
 * range it targets, the idempotency "already ran this month" check, and the
 * collection-rate formula. Kept separate from the route so they're testable
 * without a database — the actual aggregation (revenue/expenses/collection
 * status/reserve fund/tickets) is delegated to
 * services/dashboard.service.ts and services/reserve-fund.service.ts,
 * which already implement it.
 */

// ---------------------------------------------------------------------------
// previousMonthRange — the month the cron reports on
// ---------------------------------------------------------------------------

export interface MonthRange {
  start: Date;
  end: Date;
}

/**
 * The previous calendar month relative to `now`, as a UTC day range
 * (start = 1st 00:00:00.000, end = last day 23:59:59.999). Running the cron
 * on the 1st of any month reports on the month that just ended.
 */
export function previousMonthRange(now: Date): MonthRange {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-based, current month
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { start, end };
}

// ---------------------------------------------------------------------------
// isSameUtcMonth — idempotency predicate
// ---------------------------------------------------------------------------

/**
 * Whether two dates fall in the same UTC calendar month/year. Used to check
 * `Condominium.lastMonthlySummarySentAt` against the target month's start —
 * "already ran this month" per the issue's idempotency requirement. The
 * route only sets `lastMonthlySummarySentAt` when every admin's send
 * succeeded (see `allSendsSucceeded` below) — a condo whose run failed for
 * every admin stays unmarked, so the next run retries it in full.
 */
export function isSameUtcMonth(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth()
  );
}

// ---------------------------------------------------------------------------
// allSendsSucceeded — the "may we mark this condo as sent" gate
// ---------------------------------------------------------------------------

/**
 * Whether a batch of MonthlySummary sends succeeded completely — the only
 * condition under which the route marks `lastMonthlySummarySentAt`. An empty
 * batch (no ADMIN users to email) counts as succeeded: there was nothing
 * that could fail. Any failure keeps the condo eligible for a full retry on
 * the next run, rather than silently skipping it for the rest of the month
 * (the bug this guards against: marking "sent" on a run where a transient
 * Resend outage meant zero admins actually received anything).
 */
export function allSendsSucceeded(results: { success: boolean }[]): boolean {
  return results.every((r) => r.success);
}

// ---------------------------------------------------------------------------
// computeCollectionRate — paid / total, as a whole percentage
// ---------------------------------------------------------------------------

/**
 * `paidCount / totalCount` as a rounded whole percentage. Returns 0 for a
 * condominium with no charges due in the period, rather than dividing by
 * zero — the "no data" case the issue asks to handle gracefully.
 */
export function computeCollectionRate(
  paidCount: number,
  totalCount: number,
): number {
  if (totalCount <= 0) return 0;
  return Math.round((paidCount / totalCount) * 100);
}
