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
import { useBreadcrumb } from "./BreadcrumbContext";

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

function isUUID(segment: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(segment);
}

function toLabel(segment: string): string {
  // If it's a UUID, don't display it (it will be hidden in the breadcrumb)
  if (isUUID(segment)) {
    return '';
  }
  return SEGMENT_LABELS[segment] ?? segment.charAt(0).toUpperCase() + segment.slice(1);
}

export function AdminBreadcrumb() {
  const pathname = usePathname();
  const { labels } = useBreadcrumb();

  // pathname is like /pt/admin/fees — extract locale and strip it
  const parts = pathname.split("/").filter(Boolean);
  const locale = parts[0]; // First part is the locale
  const segments = parts.slice(1); // Rest are the route segments

  // Only show breadcrumb when there is more than just "admin"
  if (segments.length <= 1) {
    return null;
  }

  return (
    <div className="border-b border-border bg-background px-6 py-3">
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, index) => {
          // Skip UUID segments
          if (isUUID(segment)) {
            return null;
          }

          const isLast = index === segments.length - 1;
          // Build href for this segment (with locale included)
          const hrefSegments = [locale, ...segments.slice(0, index + 1)];
          const href = "/" + hrefSegments.join("/");

          // Use context label if available, otherwise use default label
          const customLabel = labels[segment];
          const label = customLabel?.label ?? toLabel(segment);

          return (
            <React.Fragment key={segment}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {isLast ? (
                  <BreadcrumbPage>{label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={customLabel?.href ?? href}>{label}</Link>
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
