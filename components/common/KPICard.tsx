import { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface KPICardProps {
  /**
   * Icon to display on the left (from lucide-react)
   */
  icon: ReactNode;
  /**
   * Metric label (e.g., "Total Units", "Pending Payments")
   */
  label: string;
  /**
   * Large number to display
   */
  value: string | number;
  /**
   * Optional secondary metric displayed below the value (e.g., "14 charges")
   */
  subtitle?: string;
  /**
   * Optional trend indicator
   */
  trend?: {
    percentage: number;
    direction: "up" | "down";
  };
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * KPICard component
 * Displays key performance indicators with icon, label, metric value, and optional trend
 */
export function KPICard({
  icon,
  label,
  value,
  subtitle,
  trend,
  className,
}: KPICardProps) {
  const tKpiCard = useTranslations("common.components.kpiCard");
  const trendText = trend
    ? `, ${tKpiCard(trend.direction === "up" ? "trendUp" : "trendDown", {
        percentage: Math.abs(trend.percentage),
      })}`
    : "";
  const subtitleText = subtitle ? `, ${subtitle}` : "";

  return (
    <Card
      className={cn("p-6 flex items-center gap-4", className)}
      role="status"
      aria-label={`${label}: ${value}${subtitleText}${trendText}`}
    >
      {/* Icon container */}
      <div className="flex-shrink-0 p-3 bg-secondary rounded-md text-primary">
        {icon}
      </div>

      {/* Content */}
      <div className="flex-1">
        {/* Label */}
        <p className="text-body-sm text-muted-foreground mb-1">{label}</p>

        {/* Value and Trend */}
        <div className="flex items-baseline gap-2">
          <h3 className="text-heading-2 font-bold text-foreground tabular-nums">
            {value}
          </h3>

          {trend && (
            <div
              className={cn(
                "flex items-center gap-1 text-body-sm font-medium",
                {
                  "text-status-success": trend.direction === "up",
                  "text-status-danger": trend.direction === "down",
                },
              )}
              aria-hidden="true"
            >
              {trend.direction === "up" ? (
                <TrendingUp size={16} aria-hidden="true" />
              ) : (
                <TrendingDown size={16} aria-hidden="true" />
              )}
              <span className="tabular-nums">
                {Math.abs(trend.percentage)}%
              </span>
            </div>
          )}
        </div>

        {/* Subtitle — secondary metric (e.g., "14 charges") */}
        {subtitle && (
          <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
        )}
      </div>
    </Card>
  );
}
