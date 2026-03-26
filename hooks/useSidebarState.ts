"use client";

import { useCallback, useState } from "react";

const STORAGE_KEY = "condogest-sidebar-expanded";

function readStoredExpanded(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      return JSON.parse(raw) as boolean;
    }
  } catch {
    // localStorage unavailable
  }
  return true; // default: expanded
}

/**
 * Manages the sidebar expanded/collapsed state with localStorage persistence.
 *
 * - Desktop (≥1024px): sidebar is always visible; state controls expanded (256px) vs collapsed (64px)
 * - Tablet (768–1023px): sidebar collapses to 64px icon-only; hover/click expands as overlay
 * - Mobile (<768px): sidebar is hidden by default; state controls mobile overlay open/closed
 */
export function useSidebarState() {
  // Lazy initializer reads localStorage on first render (client only).
  // This avoids a useEffect + setState pattern that causes cascading renders.
  const [isExpanded, setIsExpanded] = useState<boolean>(readStoredExpanded);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const toggleExpanded = useCallback(() => {
    setIsExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const openMobile = useCallback(() => setIsMobileOpen(true), []);
  const closeMobile = useCallback(() => setIsMobileOpen(false), []);
  const toggleMobile = useCallback(
    () => setIsMobileOpen((prev) => !prev),
    []
  );

  return {
    isExpanded,
    isMobileOpen,
    toggleExpanded,
    openMobile,
    closeMobile,
    toggleMobile,
  };
}
