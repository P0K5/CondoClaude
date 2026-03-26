import { useFormatter } from "next-intl";
import { cn } from "@/lib/utils";

interface CurrencyDisplayProps {
  /**
   * Amount to display in cents/cents (will be divided by 100)
   * or as a decimal number
   */
  amount: number;
  /**
   * Optional className for styling
   */
  className?: string;
  /**
   * Currency code (default: EUR)
   */
  currency?: string;
  /**
   * Whether to right-align (useful in table context)
   */
  rightAlign?: boolean;
}

/**
 * CurrencyDisplay component
 * Formats monetary values with locale-aware formatting
 * Supports PT locale (€ 1.234,56) and EN locale (€ 1,234.56)
 */
export function CurrencyDisplay({
  amount,
  className,
  currency = "EUR",
  rightAlign = false,
}: CurrencyDisplayProps) {
  const formatter = useFormatter();

  // Format the currency using next-intl's formatter
  const formattedAmount = formatter.number(amount, {
    style: "currency",
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <span
      className={cn(
        "font-mono text-body-sm tabular-nums",
        rightAlign && "text-right",
        className
      )}
      data-testid="currency-display"
      aria-label={`${amount} ${currency}`}
    >
      {formattedAmount}
    </span>
  );
}
