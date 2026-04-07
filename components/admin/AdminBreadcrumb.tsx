"use client";

import React from "react";
import { usePathname } from "@/src/navigation";
import { Link } from "@/src/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

/**
 * Maps route segment slugs to human-readable labels.
 * Extend this map as new routes are added.
 */
const SEGMENT_LABELS: Record<string, string> = {
  admin: "Dashboard",
  fees: "Fees",
  payments: "Payments",
  expenses: "Expenses",
  reports: "Reports",
  units: "Units",
  owners: "Owners",
  announcements: "Announcements",
  tickets: "Tickets",
  settings: "Settings",
  new: "New",
  edit: "Edit",
};

function toLabel(segment: string): string {
  return SEGMENT_LABELS[segment] ?? segment.charAt(0).toUpperCase() + segment.slice(1);
}

export function AdminBreadcrumb() {
  const pathname = usePathname();

  // pathname is like /pt/admin/fees — strip locale prefix
  const segments = pathname.split("/").slice(2).filter(Boolean);

  // Only show breadcrumb when there is more than just "admin"
  if (segments.length <= 1) {
    return null;
  }

  return (
    <div className="border-b border-border bg-background px-6 py-3">
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, index) => {
          const isLast = index === segments.length - 1;
          // Build href for this segment (with locale intact)
          const hrefSegments = ["", ...segments.slice(0, index + 1)];
          const href = hrefSegments.join("/");
          const label = toLabel(segment);

          return (
            <React.Fragment key={segment}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {isLast ? (
                  <BreadcrumbPage>{label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={href}>{label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
    </div>
  );
}
