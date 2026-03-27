"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Mail, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { inviteUserAction } from "@/app/[locale]/(admin)/owners/actions";
import type { UserRole } from "@prisma/client";

interface InviteOwnerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  condominiumId: string;
  onSuccess?: () => void;
}

export function InviteOwnerDialog({
  open,
  onOpenChange,
  condominiumId,
  onSuccess,
}: InviteOwnerDialogProps) {
  const t = useTranslations("owners.inviteDialog");
  const tRoles = useTranslations("owners.roles");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nif, setNif] = useState("");
  const [role, setRole] = useState<UserRole>("OWNER");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setIsPending(true);

    try {
      const result = await inviteUserAction({
        condominiumId,
        email,
        name,
        phone: phone || null,
        nif: nif || null,
        role,
        locale: "pt",
      });

      if (!result.success) {
        setError(result.error);
        return;
      }

      // Reset form
      setName("");
      setEmail("");
      setPhone("");
      setNif("");
      setRole("OWNER");

      // Close dialog and trigger refresh
      onOpenChange(false);
      onSuccess?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "An error occurred";
      setError(message);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="invite-name" className="text-sm font-medium text-foreground">
              {t("fields.name")} *
            </label>
            <Input
              id="invite-name"
              name="name"
              type="text"
              required
              placeholder={t("placeholders.name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="invite-email" className="text-sm font-medium text-foreground">
              {t("fields.email")} *
            </label>
            <Input
              id="invite-email"
              name="email"
              type="email"
              required
              placeholder={t("placeholders.email")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="invite-phone" className="text-sm font-medium text-foreground">
              {t("fields.phone")}
            </label>
            <Input
              id="invite-phone"
              name="phone"
              type="tel"
              placeholder={t("placeholders.phone")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="invite-nif" className="text-sm font-medium text-foreground">
              {t("fields.nif")}
            </label>
            <Input
              id="invite-nif"
              name="nif"
              type="text"
              placeholder={t("placeholders.nif")}
              value={nif}
              onChange={(e) => setNif(e.target.value)}
              disabled={isPending}
              maxLength={9}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="invite-role" className="text-sm font-medium text-foreground">
              {t("fields.role")}
            </label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as UserRole)}
              disabled={isPending}
            >
              <SelectTrigger id="invite-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="OWNER">{tRoles("OWNER")}</SelectItem>
                <SelectItem value="TENANT">{tRoles("TENANT")}</SelectItem>
                <SelectItem value="VIEWER">{tRoles("VIEWER")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-3 p-3 bg-status-info/10 rounded-md border border-status-info/20">
            <Mail className="w-4 h-4 text-status-info flex-shrink-0 mt-0.5" />
            <p className="text-sm text-status-info">{t("infoBanner")}</p>
          </div>

          {error && (
            <div className="p-3 rounded-md bg-status-danger/10 border border-status-danger/20">
              <p className="text-sm text-status-danger font-medium">{error}</p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t("submitting")}
                </>
              ) : (
                t("submitButton")
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
