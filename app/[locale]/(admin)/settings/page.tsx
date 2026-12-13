import { redirect } from "@/src/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { PenaltyPolicyForm } from "./penalty-policy-form";
import { getCondominiumSettingsAction } from "./actions";

interface SettingsPageProps {
  params: Promise<{ locale: string }>;
}

export default async function SettingsPage({ params }: SettingsPageProps) {
  const [{ locale }, session] = await Promise.all([params, getServerSession()]);
  const t = await getTranslations("settings");

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  // Fetch current settings
  const settingsResult = await getCondominiumSettingsAction();

  if (!settingsResult.success) {
    return (
      <div className="flex flex-col h-full">
        <PageHeader title={t("title")} description={t("description")} />
        <div className="flex-1 flex items-center justify-center">
          <p className="text-red-600">{settingsResult.error}</p>
        </div>
      </div>
    );
  }

  const { gracePeriodDays, penaltyType, penaltyValue } = settingsResult.data;

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-2xl space-y-6">
          <PenaltyPolicyForm
            initialGracePeriodDays={gracePeriodDays}
            initialPenaltyType={penaltyType}
            initialPenaltyValue={penaltyValue}
          />
        </div>
      </div>
    </div>
  );
}
