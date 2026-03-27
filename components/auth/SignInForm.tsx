"use client";

import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SignInFormProps {
  action: (formData: FormData) => Promise<void>;
  error?: string;
  callbackUrl: string;
}

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");

  return (
    <Button
      type="submit"
      disabled={pending}
      className="w-full h-10 bg-primary hover:bg-primary/90 text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {pending ? (
        <>
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          {t("magicLink.sending")}
        </>
      ) : (
        t("magicLink.submitButton")
      )}
    </Button>
  );
}

export default function SignInForm({
  action,
  error,
  callbackUrl,
}: SignInFormProps) {
  const t = useTranslations("auth");

  return (
    <>
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200">
          <p className="text-sm text-red-700 font-medium">
            {error}
          </p>
        </div>
      )}

      <form action={action} className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            {t("magicLink.emailLabel")}
          </label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder={t("magicLink.emailPlaceholder")}
            className="border-slate-300"
          />
        </div>

        <SubmitButton />
      </form>
    </>
  );
}
