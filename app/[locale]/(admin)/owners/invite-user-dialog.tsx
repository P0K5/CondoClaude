"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { inviteUserAction } from "./actions";

interface InviteUserDialogProps {
  condominiumId: string;
}

interface FormState {
  name: string;
  email: string;
  role: string;
  phone: string;
  nif: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  email: "",
  role: "OWNER",
  phone: "",
  nif: "",
};

export function InviteUserDialog({ condominiumId }: InviteUserDialogProps) {
  const t = useTranslations("owners");
  const [open, setOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setForm(EMPTY_FORM);
      setError(null);
      setSuccessEmail(null);
    }
    setOpen(next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsPending(true);

    const result = await inviteUserAction({
      condominiumId,
      name: form.name,
      email: form.email,
      role: form.role as "OWNER" | "TENANT" | "VIEWER" | "ADMIN",
      phone: form.phone || null,
      nif: form.nif || null,
    });

    setIsPending(false);

    if (result.success) {
      setSuccessEmail(form.email);
      setTimeout(() => handleOpenChange(false), 2500);
    } else {
      setError(result.error);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus className="h-4 w-4 mr-2" />
        {t("inviteButton")}
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("inviteDialog.title")}</DialogTitle>
          </DialogHeader>

          {successEmail ? (
            <p className="py-4 text-sm text-center text-green-600">
              {t("inviteDialog.successMessage", { email: successEmail })}
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 pt-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">
                  {t("inviteDialog.fields.name")} *
                </label>
                <Input
                  id="invite-name"
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder={t("inviteDialog.placeholders.name")}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  {t("inviteDialog.fields.email")} *
                </label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder={t("inviteDialog.placeholders.email")}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  {t("inviteDialog.fields.role")}
                </label>
                <Select
                  value={form.role}
                  onValueChange={(v) => setForm((p) => ({ ...p, role: v }))}
                >
                  <SelectTrigger className="w-full" id="invite-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OWNER">{t("roles.OWNER")}</SelectItem>
                    <SelectItem value="TENANT">{t("roles.TENANT")}</SelectItem>
                    <SelectItem value="VIEWER">{t("roles.VIEWER")}</SelectItem>
                    <SelectItem value="ADMIN">{t("roles.ADMIN")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  {t("inviteDialog.fields.phone")}
                </label>
                <Input
                  id="invite-phone"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder={t("inviteDialog.placeholders.phone")}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  {t("inviteDialog.fields.nif")}
                </label>
                <Input
                  id="invite-nif"
                  value={form.nif}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, nif: e.target.value }))
                  }
                  placeholder={t("inviteDialog.placeholders.nif")}
                  maxLength={9}
                />
              </div>

              <p className="text-xs text-muted-foreground">
                {t("inviteDialog.infoBanner")}
              </p>

              {error && (
                <p className="text-sm text-destructive">{error}</p>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                >
                  {t("inviteDialog.cancel")}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending
                    ? t("inviteDialog.submitting")
                    : t("inviteDialog.submitButton")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
