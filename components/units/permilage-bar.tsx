"use client";

import * as React from "react";
import { UnitType } from "@prisma/client";
import { CheckCircle, AlertCircle, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

interface Unit {
  identifier: string;
  type: UnitType;
  permilage: number;
}

interface PermilageBarProps {
  units: Unit[];
  isFiltered?: boolean;
  className?: string;
}

export function PermilageBar({ units, isFiltered = false, className }: PermilageBarProps) {
  const t = useTranslations("units.typeLabels");

  const totalPermilage = units.reduce((sum, unit) => sum + unit.permilage, 0);
  const unassignedPermilage = isFiltered ? 0 : Math.max(0, 1000 - totalPermilage);

  type StatusState = "success" | "warning" | "error" | "neutral";
  let status: StatusState = "neutral";
  if (!isFiltered) {
    if (totalPermilage === 1000) status = "success";
    else if (totalPermilage > 1000) status = "error";
    else status = "warning";
  }

  const getUnitColor = (type: UnitType): string => {
    switch (type) {
      case "APARTMENT": return "bg-primary";
      case "SHOP":      return "bg-status-success";
      case "GARAGE":    return "bg-status-info";
      case "STORAGE":   return "bg-status-warning";
      default:          return "bg-primary";
    }
  };

  const a11yLabel = `Permilage distribution: ${units.map((u) => `${u.identifier}: ${u.permilage}‰`).join(", ")}. Total: ${totalPermilage} / 1000‰.`;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Title with inline status */}
      <div className="flex items-center gap-2">
        <h3
          className={cn("text-body font-medium", {
            "text-foreground":        status === "neutral" || status === "warning",
            "text-status-success":    status === "success",
            "text-status-danger":     status === "error",
          })}
        >
          Total: {totalPermilage} / 1000 ‰
        </h3>
        {status === "success" && (
          <CheckCircle size={15} className="text-status-success" aria-label="Permilage totals 1000‰" />
        )}
        {status === "warning" && (
          <Tooltip content={`${unassignedPermilage}‰ unassigned`}>
            <AlertCircle size={15} className="text-status-warning cursor-default" />
          </Tooltip>
        )}
        {status === "error" && (
          <Tooltip content={`${totalPermilage - 1000}‰ over limit`}>
            <XCircle size={15} className="text-status-danger cursor-default" />
          </Tooltip>
        )}
      </div>

      {/* Bar */}
      <div
        className="flex items-stretch h-12 bg-muted rounded-md overflow-hidden border border-border"
        role="img"
        aria-label={a11yLabel}
      >
        {units.map((unit) => {
          const percentage = (unit.permilage / 1000) * 100;
          const minWidth = percentage < 5 ? 20 : 0;
          return (
            <Tooltip
              key={unit.identifier}
              content={`${unit.identifier}: ${unit.permilage}‰`}
              className="h-full"
              contentClassName="whitespace-nowrap"
              style={{
                flexBasis: `${percentage}%`,
                ...(minWidth > 0 ? { minWidth: `${minWidth}px` } : {}),
              }}
            >
              <div className={cn("h-full transition-opacity hover:opacity-80", getUnitColor(unit.type))} />
            </Tooltip>
          );
        })}

        {unassignedPermilage > 0 && (
          <div
            className="h-full flex-1"
            style={{
              flexBasis: `${(unassignedPermilage / 1000) * 100}%`,
              backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(128, 128, 128, 0.2) 10px, rgba(128, 128, 128, 0.2) 20px)",
              backgroundColor: "hsl(var(--muted))",
            }}
          />
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-primary" />{t("APARTMENT")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-status-success" />{t("SHOP")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-status-info" />{t("GARAGE")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-status-warning" />{t("STORAGE")}</span>
        {unassignedPermilage > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm border border-border" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(128,128,128,0.3) 3px, rgba(128,128,128,0.3) 6px)" }} />
            {t("UNASSIGNED")}
          </span>
        )}
      </div>
    </div>
  );
}
