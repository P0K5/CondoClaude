"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Mail, Loader2 } from "lucide-react";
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

function SubmitButton({ isPending }: { isPending: boolean }) {
  const t = useTranslations("owners.inviteDialog");

  return (
    <Button
      type="submit"
      disabled={isPending}
      className="w-full sm:w-auto"
    >
      {isPending ? (
        <>
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          {t("submitting")}
        </>
      ) : (
        t("submitButton")
      )}
    </Button>
  );
}

export function InviteOwnerDialog({
  open,
  onOpenChange,
  condominiumId,
  onSuccess,
}: InviteOwnerDialogProps) {
  const t = useTranslations("owners.inviteDialog");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nif, setNif] = useState("");
  const [role, setRole] = useState<UserRole>("OWNER");
  const { pending } = useFormStatus();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    try {
      const result = await inviteUserAction({
        condominiumId,
        email,
        name,
        phone: phone || null,
        nif: nif || null,
        role,
        locale: "pt", // Default locale
        isActive: true,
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
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name field */}
          <div className="space-y-2">
            <label
              htmlFor="name"
              className="text-sm font-medium text-foreground"
            >
              {t("fields.name")} *
            </label>
            <Input
              id="name"
              name="name"
              type="text"
              required
              placeholder={t("placeholders.name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={pending}
            />
          </div>

          {/* Email field */}
          <div className="space-y-2">
            <label
              htmlFor="email"
              className="text-sm font-medium text-foreground"
            >
              {t("fields.email")} *
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              required
              placeholder={t("placeholders.email")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pending}
            />
          </div>

          {/* Phone field */}
          <div className="space-y-2">
            <label
              htmlFor="phone"
              className="text-sm font-medium text-foreground"
            >
              {t("fields.phone")}
            </label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              placeholder={t("placeholders.phone")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={pending}
            />
          </div>

          {/* NIF field */}
          <div className="space-y-2">
            <label
              htmlFor="nif"
              className="text-sm font-medium text-foreground"
            >
              {t("fields.nif")}
            </label>
            <Input
              id="nif"
              name="nif"
              type="text"
              placeholder={t("placeholders.nif")}
              value={nif}
              onChange={(e) => setNif(e.target.value)}
              disabled={pending}
              maxLength={9}
            />
          </div>

          {/* Role select */}
          <div className="space-y-2">
            <label
              htmlFor="role"
              className="text-sm font-medium text-foreground"
            >
              {t("fields.role")}
            </label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as UserRole)}
              disabled={pending}
            >
              <SelectTrigger id="role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="OWNER">
                  {t("fields.role")} - Owner
                </SelectItem>
                <SelectItem value="TENANT">
                  {t("fields.role")} - Tenant
                </SelectItem>
                <SelectItem value="VIEWER">
                  {t("fields.role")} - Viewer
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Info banner */}
          <div className="flex gap-3 p-3 bg-blue-50 rounded-md border border-blue-200">
            <Mail className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-blue-700">{t("infoBanner")}</p>
          </div>

          {/* Error message */}
          {error && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200">
              <p className="text-sm text-red-700 font-medium">{error}</p>
            </div>
          )}

          {/* Footer buttons */}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              {t("cancel")}
            </Button>
            <SubmitButton isPending={pending} />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
