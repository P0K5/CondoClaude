import type { Prisma } from "@prisma/client";

/**
 * Shared formatting helpers for the money-notification email triggers added
 * in issue #326 (`AnnualBudgetActivation`, `MidYearRevision`,
 * `PenaltyApplied`, `CreditApplied`) — used by `services/budget.service.ts`,
 * `services/credit.service.ts` and
 * `app/api/cron/daily-financial-sweep/route.ts`. Extracted here (rather than
 * left duplicated in each call site, as the first version of #326 had it) so
 * the three money-formatting call sites can't drift from each other.
 *
 * Deliberately NOT `import type { Locale } from "@/services/email.service"`:
 * `lib/` is the lower-level module `services/` depends on, not the other way
 * around, so this re-declares the same two-value union locally rather than
 * introducing a `lib -> services` type dependency.
 */
export type NotificationLocale = "pt" | "en";

// Exported (not just used internally) so a caller needing a different
// format than `monthYearLabel()` below — e.g. budget.service.ts's
// `formatEffectiveDate()`, which needs a lowercase, day-prefixed PT form —
// isn't forced to duplicate the month names themselves, only the surrounding
// format string.
export const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export const MONTH_NAMES_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** `User.locale` is a plain `String` column (not a Prisma enum) — anything
 * other than `"en"` (including null/undefined/a future unsupported value)
 * falls back to `"pt"`, the platform default. */
export function resolveLocale(
  userLocale: string | null | undefined,
): NotificationLocale {
  return userLocale === "en" ? "en" : "pt";
}

/** Formats a money amount the same way across every notification email —
 * matches `sendReceiptEmail`'s existing `€ X,XX` convention, which is
 * locale-agnostic today (see that function's own formatting). */
export function formatEuro(amount: Prisma.Decimal): string {
  return `€ ${amount.toFixed(2).replace(".", ",")}`;
}

/** e.g. "Março 2026" / "March 2026" — month taken from `date`, not passed
 * separately, so callers can't accidentally mismatch a month number against
 * the wrong fiscal year. */
export function monthYearLabel(date: Date, locale: NotificationLocale): string {
  const names = locale === "en" ? MONTH_NAMES_EN : MONTH_NAMES_PT;
  return `${names[date.getMonth()]} ${date.getFullYear()}`;
}
