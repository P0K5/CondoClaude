"use client";

import { useState, ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface ConfirmDialogProps {
  /**
   * Whether the dialog is open
   */
  open: boolean;
  /**
   * Callback to close the dialog
   */
  onOpenChange: (open: boolean) => void;
  /**
   * Dialog title
   */
  title: string;
  /**
   * Dialog description/warning message
   */
  description: string;
  /**
   * Callback when user confirms
   */
  onConfirm: () => void | Promise<void>;
  /**
   * Optional custom confirm button label
   */
  confirmLabel?: string;
  /**
   * Whether to require two-step confirmation (typing entity name)
   */
  requireTyping?: boolean;
  /**
   * Entity name to type for two-step confirmation
   */
  entityName?: string;
  /**
   * Whether confirm button is disabled (for async operations)
   */
  isLoading?: boolean;
  /**
   * Optional danger icon (default: AlertCircle)
   */
  icon?: ReactNode;
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * ConfirmDialog component
 * Modal for destructive actions with optional two-step confirmation
 * Displays warning icon + message + cancel/confirm buttons
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmLabel,
  requireTyping = false,
  entityName = "",
  isLoading = false,
  icon = <AlertCircle size={32} />,
  className,
}: ConfirmDialogProps) {
  const t = useTranslations("common.components.confirmDialog");
  const tCommon = useTranslations("common.buttons");
  const [typedValue, setTypedValue] = useState("");

  // Check if user can confirm
  const canConfirm = !requireTyping || typedValue === entityName;

  const handleConfirm = async () => {
    if (!canConfirm) return;
    try {
      await onConfirm();
      setTypedValue(""); // Reset after confirmation
      onOpenChange(false);
    } catch (error) {
      console.error("Confirm dialog error:", error);
    }
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen || !isLoading) {
      setTypedValue(""); // Reset when closing
      onOpenChange(newOpen);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={cn("sm:max-w-md", className)}>
        <DialogHeader className="text-left">
          {/* Warning Icon */}
          <div className="mb-4 flex justify-center text-destructive">
            {icon}
          </div>

          {/* Title */}
          <DialogTitle className="text-heading-2">{title}</DialogTitle>

          {/* Description */}
          <DialogDescription className="mt-2 text-body">
            {description}
          </DialogDescription>
        </DialogHeader>

        {/* Two-step confirmation input */}
        {requireTyping && (
          <div className="py-4 space-y-3">
            <p className="text-body-sm text-muted-foreground">
              {t("typeToConfirm", { name: entityName })}
            </p>
            <Input
              type="text"
              placeholder={entityName}
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              className="font-mono"
              aria-label={`Type ${entityName} to confirm`}
              autoFocus
            />
          </div>
        )}

        {/* Footer with buttons */}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isLoading}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={!canConfirm || isLoading}
            aria-label={confirmLabel || tCommon("confirm")}
          >
            {isLoading ? "Loading..." : confirmLabel || tCommon("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
