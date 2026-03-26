"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { PortalTopBar } from "./PortalTopBar";

interface PortalLayoutShellProps {
  children: React.ReactNode;
  condominiumName?: string;
  unreadCount?: number;
}

export function PortalLayoutShell({
  children,
  condominiumName,
  unreadCount = 0,
}: PortalLayoutShellProps) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <PortalTopBar
        condominiumName={condominiumName}
        unreadCount={unreadCount}
      />

      {/* Main content */}
      <main className="flex-1 pt-14">
        {/* Content wrapper: max-width 1200px, centered */}
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-center gap-4 px-4 py-6 sm:px-6 lg:px-8">
          <span className="text-sm text-muted-foreground">
            © 2026 CondoGest
          </span>
          <span className="text-muted-foreground">•</span>
          <a
            href="#help"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
          >
            Help
          </a>
          <span className="text-muted-foreground">•</span>
          <a
            href="#privacy"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
          >
            Privacy
          </a>
        </div>
      </footer>
    </div>
  );
}
