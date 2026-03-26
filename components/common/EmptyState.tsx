import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  /**
   * Icon to display (from lucide-react or any ReactNode)
   */
  icon: ReactNode;
  /**
   * Main heading/title
   */
  title: string;
  /**
   * Description text
   */
  description: string;
  /**
   * Optional action button
   */
  action?: {
    label: string;
    onClick: () => void;
  };
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * EmptyState component
 * Displays centered icon + heading + description + optional CTA button
 * Used when lists/tables have no data
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center py-12 px-4 text-center",
        className
      )}
      role="status"
      aria-label={`${title}: ${description}`}
    >
      {/* Icon */}
      <div className="mb-4 p-4 bg-secondary rounded-lg text-muted-foreground">
        <div className="flex justify-center">{icon}</div>
      </div>

      {/* Title */}
      <h2 className="text-heading-2 text-foreground mb-2">{title}</h2>

      {/* Description */}
      <p className="text-body text-muted-foreground mb-6 max-w-sm">
        {description}
      </p>

      {/* Action Button */}
      {action && (
        <Button onClick={action.onClick} variant="default">
          {action.label}
        </Button>
      )}
    </div>
  );
}
