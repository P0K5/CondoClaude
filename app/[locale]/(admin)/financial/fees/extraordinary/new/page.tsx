import { setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { ExtraordinaryFeeWizardClient } from "./extraordinary-fee-wizard-client";
import { redirect } from "@/src/navigation";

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
    return redirect({ href: "/auth/signin", locale });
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
      activeUnitCount={activeUnits.length}
    />
  );
}
