import { Badge } from "@/components/ui/badge";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { CheckCircle, AlertCircle, Clock, XCircle, Pause } from "lucide-react";
import { ReactNode } from "react";

/**
 * Status enums that can be displayed with StatusBadge
 */
export type StatusType =
  | "PAID"
  | "PENDING"
  | "OVERDUE"
  | "PARTIAL"
  | "OPEN"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED"
  | "ACTIVE"
  | "INACTIVE"
  | "DRAFT"
  | "PUBLISHED"
  | "CANCELLED"
  | "PENALTY_ONLY";

interface StatusConfig {
  variant: "success" | "warning" | "danger" | "info" | "default";
  icon: ReactNode;
  label: string;
}

/**
 * Status configuration mapping
 * Defines color, icon, and label for each status type
 */
const STATUS_CONFIG: Record<StatusType, StatusConfig> = {
  PAID: {
    variant: "success",
    icon: <CheckCircle size={14} />,
    label: "paid",
  },
  PENDING: {
    variant: "warning",
    icon: <Clock size={14} />,
    label: "pending",
  },
  OVERDUE: {
    variant: "danger",
    icon: <AlertCircle size={14} />,
    label: "overdue",
  },
  PARTIAL: {
    variant: "warning",
    icon: <Clock size={14} />,
    label: "pending",
  },
  OPEN: {
    variant: "info",
    icon: <AlertCircle size={14} />,
    label: "open",
  },
  IN_PROGRESS: {
    variant: "info",
    icon: <Pause size={14} />,
    label: "inProgress",
  },
  RESOLVED: {
    variant: "success",
    icon: <CheckCircle size={14} />,
    label: "resolved",
  },
  CLOSED: {
    variant: "default",
    icon: <XCircle size={14} />,
    label: "closed",
  },
  ACTIVE: {
    variant: "success",
    icon: <CheckCircle size={14} />,
    label: "active",
  },
  INACTIVE: {
    variant: "default",
    icon: <XCircle size={14} />,
    label: "inactive",
  },
  DRAFT: {
    variant: "default",
    icon: <Pause size={14} />,
    label: "draft",
  },
  PUBLISHED: {
    variant: "success",
    icon: <CheckCircle size={14} />,
    label: "published",
  },
  CANCELLED: {
    variant: "danger",
    icon: <XCircle size={14} />,
    label: "cancelled",
  },
  PENALTY_ONLY: {
    variant: "danger",
    icon: <AlertCircle size={14} />,
    label: "penaltyOnly",
  },
};

interface StatusBadgeProps {
  /**
   * Status type to display
   */
  status: StatusType;
  /**
   * Optional size variant
   */
  size?: "sm" | "default";
  /**
   * Optional className for styling
   */
  className?: string;
  /**
   * Optional test id, forwarded to the underlying element
   */
  "data-testid"?: string;
}

/**
 * StatusBadge component
 * Maps entity status enums to semantic colors and icons
 */
export function StatusBadge({
  status,
  size = "default",
  className,
  "data-testid": testId,
}: StatusBadgeProps) {
  const t = useTranslations("common.status");
  const config = STATUS_CONFIG[status];

  if (!config) {
    console.warn(`Unknown status: ${status}`);
    return null;
  }

  // Type-safe translation key lookup
  const labelKey = config.label as
    | "paid"
    | "pending"
    | "overdue"
    | "open"
    | "closed"
    | "active"
    | "inactive"
    | "draft"
    | "published"
    | "cancelled"
    | "inProgress"
    | "resolved"
    | "penaltyOnly";

  return (
    <Badge
      variant={config.variant}
      className={cn(
        "flex items-center gap-1 font-medium",
        size === "sm" && "px-2 py-0.5 text-xs",
        className,
      )}
      role="status"
      aria-label={t(labelKey)}
      data-testid={testId}
    >
      {config.icon}
      <span>{t(labelKey)}</span>
    </Badge>
  );
}
