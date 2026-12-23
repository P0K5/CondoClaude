import { redirect } from "@/src/navigation";
import { getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { EmailPreviewClient } from "./email-preview-client";
import { resolveEmailTemplatesPageAccess } from "./access";

interface EmailTemplatesPageProps {
  params: Promise<{ locale: string }>;
}

export default async function EmailTemplatesPage({
  params,
}: EmailTemplatesPageProps) {
  const [{ locale }, session] = await Promise.all([params, getServerSession()]);

  setRequestLocale(locale);

  const access = resolveEmailTemplatesPageAccess(session);
  if (access.action === "redirect") {
    return redirect({ href: access.href, locale });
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
