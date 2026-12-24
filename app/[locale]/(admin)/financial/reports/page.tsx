import { setRequestLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/src/navigation";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { ReportsClient } from "./reports-client";

interface ReportsPageProps {
  params: Promise<{ locale: string }>;
}

export default async function ReportsPage({ params }: ReportsPageProps) {
  const [{ locale }, session] = await Promise.all([params, getServerSession()]);
  setRequestLocale(locale);

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  if (session.user.role !== "ADMIN") {
    return redirect({
      href: { pathname: "/auth/error", query: { error: "AccessDenied" } },
      locale,
    });
  }

  const t = await getTranslations({ locale, namespace: "financial.reports" });

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={t("title")} description={t("description")} />
      <ReportsClient locale={locale} />
    </div>
  );
}
