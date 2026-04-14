"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/src/navigation";
import {
  LayoutDashboard,
  Receipt,
  CreditCard,
  TrendingDown,
  BarChart3,
  Building2,
  Users,
  Megaphone,
  Ticket,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
  Landmark,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  key: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
}

interface NavSection {
  sectionKey: string;
  labelKey: string;
  items: NavItem[];
}

const NAV_ITEMS_TOP: NavItem[] = [
  {
    key: "dashboard",
    href: "/admin",
    icon: LayoutDashboard,
    labelKey: "dashboard",
  },
];

const NAV_SECTIONS: NavSection[] = [
  {
    sectionKey: "financial",
    labelKey: "financial",
    items: [
      { key: "budgets", href: "/financial/budgets", icon: Landmark, labelKey: "budgets" },
      { key: "fees", href: "/financial/fees", icon: Receipt, labelKey: "fees" },
      { key: "budgets", href: "/financial/budgets", icon: Landmark, labelKey: "budgets" },
      {
        key: "payments",
        href: "/admin/payments",
        icon: CreditCard,
        labelKey: "payments",
      },
      {
        key: "expenses",
        href: "/admin/expenses",
        icon: TrendingDown,
        labelKey: "expenses",
      },
      {
        key: "reports",
        href: "/admin/reports",
        icon: BarChart3,
        labelKey: "reports",
      },
    ],
  },
  {
    sectionKey: "management",
    labelKey: "management",
    items: [
      {
        key: "units",
        href: "/units",
        icon: Building2,
        labelKey: "units",
      },
      {
        key: "owners",
        href: "/owners",
        icon: Users,
        labelKey: "owners",
      },
    ],
  },
  {
    sectionKey: "communication",
    labelKey: "communication",
    items: [
      {
        key: "announcements",
        href: "/admin/announcements",
        icon: Megaphone,
        labelKey: "announcements",
      },
      {
        key: "tickets",
        href: "/admin/tickets",
        icon: Ticket,
        labelKey: "tickets",
      },
    ],
  },
];

const SETTINGS_ITEM: NavItem = {
  key: "settings",
  href: "/admin/settings",
  icon: Settings,
  labelKey: "settings",
};

type AdminNavKey = keyof {
  dashboard: string;
  financial: string;
  budgets: string;
  fees: string;
  budgets: string;
  payments: string;
  expenses: string;
  reports: string;
  management: string;
  units: string;
  owners: string;
  communication: string;
  announcements: string;
  tickets: string;
  settings: string;
};

interface NavLinkProps {
  item: NavItem;
  isExpanded: boolean;
  currentPath: string;
  onNavigate?: () => void;
}

function NavLink({
  item,
  isExpanded,
  currentPath,
  onNavigate,
}: NavLinkProps) {
  const t = useTranslations("navigation.admin");
  const Icon = item.icon;

  // Exact match for dashboard, prefix match for others
  const isActive =
    item.href === "/admin"
      ? currentPath === "/admin" || currentPath === "/admin/"
      : currentPath.startsWith(item.href);

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn(
        "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        isActive
          ? [
              "bg-primary-foreground/15 text-primary-foreground",
              "before:absolute before:left-0 before:top-0 before:h-full before:w-[3px]",
              "before:rounded-l-sm before:bg-accent",
            ]
          : "text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground"
      )}
      aria-current={isActive ? "page" : undefined}
    >
      <Icon
        className={cn(
          "h-5 w-5 shrink-0",
          isActive
            ? "text-primary-foreground"
            : "text-primary-foreground/70 group-hover:text-primary-foreground"
        )}
        aria-hidden="true"
      />
      {isExpanded ? (
        <span className="truncate">{t(item.labelKey as AdminNavKey)}</span>
      ) : (
        <span className="sr-only">{t(item.labelKey as AdminNavKey)}</span>
      )}
    </Link>
  );
}

function SidebarNav({
  isExpanded,
  currentPath,
  onNavigate,
}: {
  isExpanded: boolean;
  currentPath: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations("navigation");

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Admin navigation">
      {/* Top-level items */}
      <div className="space-y-0.5">
        {NAV_ITEMS_TOP.map((item) => (
          <NavLink
            key={item.key}
            item={item}
            isExpanded={isExpanded}
            currentPath={currentPath}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      {/* Sectioned navigation */}
      {NAV_SECTIONS.map((section) => (
        <div key={section.sectionKey} className="mt-6">
          {isExpanded ? (
            <p className="mb-1 px-3 text-xs font-medium uppercase tracking-wider text-primary-foreground/50 select-none">
              {t(`admin.${section.labelKey}` as "admin.financial")}
            </p>
          ) : (
            <div
              className="mb-2 mx-2 h-px bg-primary-foreground/20"
              aria-hidden="true"
            />
          )}
          <div className="space-y-0.5">
            {section.items.map((item) => (
              <NavLink
                key={item.key}
                item={item}
                isExpanded={isExpanded}
                currentPath={currentPath}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

interface AdminSidebarProps {
  isExpanded: boolean;
  isMobileOpen: boolean;
  onToggleExpanded: () => void;
  onCloseMobile: () => void;
}

function SidebarHeader({
  isExpanded,
  showToggle,
  showClose,
  onToggle,
  onClose,
}: {
  isExpanded: boolean;
  showToggle: boolean;
  showClose: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("navigation.common");

  return (
    <div className="flex h-14 items-center border-b border-primary-foreground/10 px-3">
      {isExpanded && (
        <span className="flex-1 truncate text-base font-semibold text-primary-foreground">
          {t("appName")}
        </span>
      )}
      {showToggle && (
        <button
          onClick={onToggle}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-md",
            "text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground",
            "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !isExpanded && "mx-auto"
          )}
          aria-label={t("toggleSidebar")}
        >
          {isExpanded ? (
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      )}
      {showClose && (
        <button
          onClick={onClose}
          className={cn(
            "ml-auto flex h-8 w-8 items-center justify-center rounded-md",
            "text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground",
            "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
          aria-label={t("closeMenu")}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function SidebarFooter({
  isExpanded,
  currentPath,
  onNavigate,
}: {
  isExpanded: boolean;
  currentPath: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="border-t border-primary-foreground/10 px-3 py-3">
      <NavLink
        item={SETTINGS_ITEM}
        isExpanded={isExpanded}
        currentPath={currentPath}
        onNavigate={onNavigate}
      />
    </div>
  );
}

export function AdminSidebar({
  isExpanded,
  isMobileOpen,
  onToggleExpanded,
  onCloseMobile,
}: AdminSidebarProps) {
  // next-intl's usePathname already strips the locale prefix
  // e.g., on /pt/units it returns "/units", not "/pt/units"
  const currentPath = usePathname() || "/admin";

  return (
    <>
      {/* Desktop sidebar (≥1024px) — always visible */}
      <aside
        className={cn(
          "hidden lg:flex flex-col fixed inset-y-0 left-0 z-30",
          "bg-primary transition-all duration-300",
          isExpanded ? "w-64" : "w-16"
        )}
        aria-label="Admin sidebar"
      >
        <SidebarHeader
          isExpanded={isExpanded}
          showToggle
          showClose={false}
          onToggle={onToggleExpanded}
          onClose={onCloseMobile}
        />
        <SidebarNav
          isExpanded={isExpanded}
          currentPath={currentPath}
        />
        <SidebarFooter isExpanded={isExpanded} currentPath={currentPath} />
      </aside>

      {/* Tablet sidebar (768–1023px) — icon-only, expands on hover */}
      <aside
        className={cn(
          "hidden md:flex lg:hidden flex-col fixed inset-y-0 left-0 z-30",
          "bg-primary w-16 hover:w-64 group/tablet transition-all duration-300 overflow-hidden"
        )}
        aria-label="Admin sidebar"
      >
        <SidebarHeader
          isExpanded={false}
          showToggle={false}
          showClose={false}
          onToggle={onToggleExpanded}
          onClose={onCloseMobile}
        />
        <SidebarNav
          isExpanded={false}
          currentPath={currentPath}
        />
        <SidebarFooter isExpanded={false} currentPath={currentPath} />
      </aside>

      {/* Mobile overlay (< 768px) */}
      {isMobileOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          {/* Drawer */}
          <aside
            className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-primary md:hidden"
            aria-label="Admin sidebar"
          >
            <SidebarHeader
              isExpanded
              showToggle={false}
              showClose
              onToggle={onToggleExpanded}
              onClose={onCloseMobile}
            />
            <SidebarNav
              isExpanded
              currentPath={currentPath}
              onNavigate={onCloseMobile}
            />
            <SidebarFooter
              isExpanded
              currentPath={currentPath}
              onNavigate={onCloseMobile}
            />
          </aside>
        </>
      )}
    </>
  );
}
