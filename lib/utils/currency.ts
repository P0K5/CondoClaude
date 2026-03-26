/**
 * Format a monetary amount in euros according to locale conventions.
 *
 * PT: € 1.234,56  (period as thousands separator, comma as decimal)
 * EN: € 1,234.56  (comma as thousands separator, period as decimal)
 */
export function formatCurrency(amount: number, locale: string): string {
  const intlLocale = locale === "pt" ? "pt-PT" : "en-IE";

  return new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format a date according to locale conventions.
 *
 * PT: dd/mm/yyyy
 * EN: mm/dd/yyyy
 */
export function formatDate(date: Date, locale: string): string {
  const intlLocale = locale === "pt" ? "pt-PT" : "en-US";

  return new Intl.DateTimeFormat(intlLocale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}
