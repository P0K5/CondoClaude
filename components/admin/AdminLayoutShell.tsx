"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { AdminSidebar } from "./AdminSidebar";
import { AdminTopBar } from "./AdminTopBar";
import { AdminBreadcrumb } from "./AdminBreadcrumb";
import { BreadcrumbProvider } from "./BreadcrumbContext";
import { useSidebar } from "./SidebarContext";

interface AdminLayoutShellProps {
  children: React.ReactNode;
}

export function AdminLayoutShell({ children }: AdminLayoutShellProps) {
  const { isExpanded, isMobileOpen, toggleExpanded, openMobile, closeMobile } =
    useSidebar();

  return (
    <BreadcrumbProvider>
      <div className="min-h-screen bg-background">
        {/* Sidebar */}
        <AdminSidebar
          isExpanded={isExpanded}
          isMobileOpen={isMobileOpen}
          onToggleExpanded={toggleExpanded}
          onCloseMobile={closeMobile}
        />

        {/* Top bar */}
        <AdminTopBar
          onOpenMobile={openMobile}
          isSidebarExpanded={isExpanded}
        />

        {/* Main content — offset for sidebar and top bar */}
        <main
          className={cn(
            "min-h-screen pt-14 transition-all duration-300",
            // No left offset on mobile
            "ml-0",
            // Tablet: offset for 64px icon sidebar
            "md:ml-16",
            // Desktop: offset depends on sidebar expanded state
            isExpanded ? "lg:ml-64" : "lg:ml-16"
          )}
        >
          {/* Breadcrumb bar — only rendered when breadcrumb has content */}
          <AdminBreadcrumb />

          {/* Page content */}
          <div className="px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </div>
        </main>
      </div>
    </BreadcrumbProvider>
  );
}
