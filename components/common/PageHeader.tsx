import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /**
   * Page title (displayed as h1)
   */
  title: string;
  /**
   * Optional description text below the title
   */
  description?: string;
  /**
   * Optional right-aligned action buttons/controls
   */
  actions?: ReactNode;
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * PageHeader component
 * Displays page title (h1) + optional description + right-aligned action buttons
 * Used consistently across all pages
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 py-6 border-b border-border",
        className
      )}
    >
      {/* Left side: Title and description */}
      <div className="flex-1">
        <h1 className="text-heading-1 text-foreground mb-1">{title}</h1>
        {description && (
          <p className="text-body text-muted-foreground">{description}</p>
        )}
      </div>

      {/* Right side: Actions */}
      {actions && (
        <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>
      )}
    </div>
  );
}
