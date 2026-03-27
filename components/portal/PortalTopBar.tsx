"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/src/navigation";
import { Menu, Bell, User, LogOut, Home, CreditCard, Megaphone, Ticket } from "lucide-react";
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

interface PortalTopBarProps {
  condominiumName?: string;
  unreadCount?: number;
}

interface NavLink {
  key: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
}

const PORTAL_NAV_LINKS: NavLink[] = [
  {
    key: "dashboard",
    href: "/portal",
    icon: Home,
    labelKey: "home",
  },
  {
    key: "payments",
    href: "/portal/payments",
    icon: CreditCard,
    labelKey: "payments",
  },
  {
    key: "announcements",
    href: "/portal/announcements",
    icon: Megaphone,
    labelKey: "announcements",
  },
  {
    key: "tickets",
    href: "/portal/tickets",
    icon: Ticket,
    labelKey: "tickets",
  },
];

export function PortalTopBar({
  condominiumName = "CondoGest",
  unreadCount = 0
}: PortalTopBarProps) {
  const t = useTranslations("navigation");
  const pathname = usePathname();
  const router = useRouter();

  const isActive = (href: string) => {
    if (href === "/portal") return pathname === href;
    return pathname === href || pathname.startsWith(href + "/");
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-20 flex h-14 items-center border-b border-border bg-background px-4 gap-4">
      {/* Left: CondoGest branding + condominium name */}
      <div className="flex items-center gap-2">
        <span className="font-semibold text-foreground text-base hidden sm:block">
          {t("common.appName")}
        </span>
        {condominiumName && condominiumName !== "CondoGest" && (
          <>
            <span className="text-muted-foreground hidden sm:block">•</span>
            <span className="text-sm text-muted-foreground hidden sm:block">
              {condominiumName}
            </span>
          </>
        )}
      </div>

      {/* Center-left: Horizontal nav links (desktop only) */}
      <nav className="hidden md:flex items-center gap-1">
        {PORTAL_NAV_LINKS.map((link) => {
          const Icon = link.icon;
          const active = isActive(link.href);
          return (
            <Link
              key={link.key}
              href={link.href}
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{t(`portal.${link.labelKey}`)}</span>
            </Link>
          );
        })}
      </nav>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Right: Language toggle, notifications, avatar, mobile menu */}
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
                  OW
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
            <DropdownMenuItem className="text-destructive focus:text-destructive">
              <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("common.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Mobile menu (hamburger) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-md md:hidden",
                "text-muted-foreground hover:bg-secondary hover:text-foreground",
                "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              )}
              aria-label={t("common.openMenu")}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {PORTAL_NAV_LINKS.map((link) => {
              const Icon = link.icon;
              const active = isActive(link.href);
              return (
                <DropdownMenuItem
                  key={link.key}
                  className={cn(
                    active && "bg-primary text-primary-foreground"
                  )}
                  onClick={() => router.push(link.href)}
                >
                  <Icon className="mr-2 h-4 w-4" aria-hidden="true" />
                  <span>{t(`portal.${link.labelKey}`)}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
