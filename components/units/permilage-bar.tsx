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
  className?: string;
}

/**
 * Permilage Visualization Bar Component
 * Displays a stacked horizontal bar where each segment represents a unit's permilage
 * Shows warnings when total permilage doesn't equal 1000
 */
export function PermilageBar({ units, className }: PermilageBarProps) {
  const t = useTranslations("units.typeLabels");

  // Calculate total permilage
  const totalPermilage = units.reduce((sum, unit) => sum + unit.permilage, 0);
  const unassignedPermilage = Math.max(0, 1000 - totalPermilage);

  // Determine warning state
  let warningState: "success" | "warning" | "error" = "success";
  let warningIcon = <CheckCircle size={16} className="text-status-success" />;
  let warningLabel = "Permilage totals 1000‰";

  if (totalPermilage < 1000) {
    warningState = "warning";
    warningIcon = <AlertCircle size={16} className="text-status-warning" />;
    warningLabel = `${unassignedPermilage}‰ unassigned`;
  } else if (totalPermilage > 1000) {
    warningState = "error";
    warningIcon = <XCircle size={16} className="text-status-danger" />;
    warningLabel = `${totalPermilage - 1000}‰ over limit`;
  }

  // Get color class for unit type
  const getUnitColor = (type: UnitType): string => {
    switch (type) {
      case "APARTMENT":
        return "bg-primary";
      case "SHOP":
        return "bg-status-success";
      case "GARAGE":
        return "bg-muted";
      case "STORAGE":
        return "bg-status-warning";
      default:
        return "bg-primary";
    }
  };

  // Create accessibility label describing the distribution
  const distributionLabel = units
    .map((u) => `${u.identifier}: ${u.permilage}‰`)
    .join(", ");
  const a11yLabel = `Permilage distribution: ${distributionLabel}. Total: ${totalPermilage} / 1000‰.${
    unassignedPermilage > 0 ? ` ${unassignedPermilage}‰ unassigned.` : ""
  }`;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Title and Total */}
      <div className="flex items-center justify-between">
        <h3 className="text-body font-medium text-foreground">
          Total: {totalPermilage} / 1000 ‰
        </h3>
      </div>

      {/* Bar Container */}
      <div
        className="flex items-stretch h-12 bg-muted rounded-md overflow-hidden border border-border"
        role="img"
        aria-label={a11yLabel}
      >
        {/* Unit segments */}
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
              <div
                className={cn("h-full transition-opacity hover:opacity-80", getUnitColor(unit.type))}
              />
            </Tooltip>
          );
        })}

        {/* Unassigned segment (hatched pattern) */}
        {unassignedPermilage > 0 && (
          <div
            className="h-full flex-1"
            style={{
              flexBasis: `${(unassignedPermilage / 1000) * 100}%`,
              backgroundImage:
                "repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(128, 128, 128, 0.2) 10px, rgba(128, 128, 128, 0.2) 20px)",
              backgroundColor: "hsl(var(--muted))",
            }}
          />
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-primary" />{t("APARTMENT")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-status-success" />{t("SHOP")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-muted border border-border" />{t("GARAGE")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-status-warning" />{t("STORAGE")}</span>
        {unassignedPermilage > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm border border-border" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(128,128,128,0.3) 3px, rgba(128,128,128,0.3) 6px)" }} />
            {t("UNASSIGNED")}
          </span>
        )}
      </div>

      {/* Warning/Status Section */}
      {warningState !== "success" && (
        <div
          className={cn("flex items-center gap-2 p-3 rounded-md border", {
            "bg-status-warning/10 border-status-warning/20": warningState === "warning",
            "bg-status-danger/10 border-status-danger/20": warningState === "error",
          })}
          role="alert"
        >
          {warningIcon}
          <span
            className={cn("text-body-sm font-medium", {
              "text-status-warning": warningState === "warning",
              "text-status-danger": warningState === "error",
            })}
          >
            {warningLabel}
          </span>
        </div>
      )}

      {/* Success State */}
      {warningState === "success" && (
        <div className="flex items-center gap-2 p-3 rounded-md border bg-status-success/10 border-status-success/20">
          {warningIcon}
          <span className="text-body-sm font-medium text-status-success">
            {warningLabel}
          </span>
        </div>
      )}
    </div>
  );
}
