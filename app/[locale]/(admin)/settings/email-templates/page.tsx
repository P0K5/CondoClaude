import { redirect } from "@/src/navigation";
import { getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { EmailPreviewClient } from "./email-preview-client";

interface EmailTemplatesPageProps {
  params: Promise<{ locale: string }>;
}

export default async function EmailTemplatesPage({
  params,
}: EmailTemplatesPageProps) {
  const [{ locale }, session] = await Promise.all([params, getServerSession()]);

  setRequestLocale(locale);

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  // Admin-only per issue #65 — this route has no `/admin/` URL segment, so
  // src/proxy.ts's isAdminPath() middleware check never applies to it (it
  // only matches paths literally starting with `/<locale>/admin/`); the
  // page must gate itself. Matches the redirect target the middleware uses
  // for the same AccessDenied case on routes it does cover.
  if (session.user.role !== "ADMIN") {
    return redirect({
      href: { pathname: "/auth/error", query: { error: "AccessDenied" } },
      locale,
    });
  }

  const t = await getTranslations("settings.emailTemplates");

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-6xl h-full flex flex-col">
          <EmailPreviewClient />
        </div>
      </div>
    </div>
  );
}
