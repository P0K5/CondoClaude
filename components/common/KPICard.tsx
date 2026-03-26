import { ReactNode } from "react";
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
  trend,
  className,
}: KPICardProps) {
  return (
    <Card
      className={cn("p-6 flex items-center gap-4", className)}
      role="status"
      aria-label={`${label}: ${value}`}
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
              className={cn("flex items-center gap-1 text-body-sm font-medium", {
                "text-status-success": trend.direction === "up",
                "text-status-danger": trend.direction === "down",
              })}
              aria-label={`Trend: ${trend.percentage}% ${trend.direction}`}
            >
              {trend.direction === "up" ? (
                <TrendingUp size={16} />
              ) : (
                <TrendingDown size={16} />
              )}
              <span className="tabular-nums">{Math.abs(trend.percentage)}%</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
