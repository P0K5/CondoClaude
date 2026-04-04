"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Menu, Bell, User, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/actions/auth";

interface AdminTopBarProps {
  /** Called when the hamburger button is clicked (mobile) */
  onOpenMobile: () => void;
  /** Whether we're in expanded sidebar mode (desktop) */
  isSidebarExpanded: boolean;
  /** Unread notification count — 0 hides the badge */
  unreadCount?: number;
}

export function AdminTopBar({
  onOpenMobile,
  isSidebarExpanded,
  unreadCount = 0,
}: AdminTopBarProps) {
  const t = useTranslations("navigation");

  return (
    <header
      className={cn(
        // right-scroll-bar-position: react-remove-scroll-bar's class that adjusts right
        // offset by the scrollbar width when a modal locks scroll — prevents layout shift
        "right-scroll-bar-position",
        "fixed top-0 right-0 z-20 flex h-14 items-center border-b border-border bg-background px-4 gap-4",
        // Account for sidebar width on different breakpoints
        "left-0 md:left-16 lg:left-16 transition-all duration-300",
        isSidebarExpanded && "lg:left-64"
      )}
    >
      {/* Left: hamburger (mobile only) + app name */}
      <div className="flex items-center gap-3">
        {/* Hamburger — only visible on mobile (< 768px) */}
        <button
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-md md:hidden",
            "text-muted-foreground hover:bg-secondary hover:text-foreground",
            "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
          onClick={onOpenMobile}
          aria-label={t("common.openMenu")}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* App name — always visible */}
        <span className="font-semibold text-foreground text-base hidden sm:block">
          {t("common.appName")}
        </span>
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Right: language toggle, notifications, avatar */}
      <div className="flex items-center gap-2">
        {/* Language toggle */}
        <LanguageSwitcher />

        {/* Notification bell */}
        <button
          className={cn(
            "relative flex h-9 w-9 items-center justify-center rounded-md",
            "text-muted-foreground hover:bg-secondary hover:text-foreground",
            "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
          aria-label={t("common.notifications")}
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              className={cn(
                "absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center",
                "rounded-full bg-destructive text-destructive-foreground text-[10px] font-medium"
              )}
              aria-label={`${unreadCount} unread notifications`}
              role="status"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {/* Avatar dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              )}
              aria-label={t("common.profile")}
            >
              <Avatar className="h-8 w-8">
                <AvatarImage src="" alt="" />
                <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
                  AD
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>{t("common.profile")}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
              <User className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("common.profile")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive cursor-pointer"
              onSelect={() => signOutAction()}
            >
              <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("common.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
