import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { ExtraordinaryFeeWizardClient } from "./extraordinary-fee-wizard-client";

interface NewExtraordinaryFeePageProps {
  params: Promise<{ locale: string }>;
}

export default async function NewExtraordinaryFeePage({
  params,
}: NewExtraordinaryFeePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    redirect("/auth/signin");
  }

  const condominiumId = session.user.condominiumId;

  const activeUnits = await prisma.unit.findMany({
    where: { condominiumId, isActive: true },
    select: { id: true, identifier: true },
    orderBy: { identifier: "asc" },
  });

  return (
    <ExtraordinaryFeeWizardClient
      condominiumId={condominiumId}
      locale={locale}
      activeUnitCount={activeUnits.length}
    />
  );
}
