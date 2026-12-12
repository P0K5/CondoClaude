import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/src/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { BudgetWizardClient } from "./budget-wizard-client";

interface NewBudgetPageProps {
  params: Promise<{ locale: string }>;
}

export default async function NewBudgetPage({ params }: NewBudgetPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  // Fetch the condo's default reserve fund percentage to pre-fill the wizard
  const condo = await prisma.condominium.findUnique({
    where: { id: condominiumId },
    select: { reserveFundPercentage: true },
  });

  const defaultReserveFundPercentage = condo?.reserveFundPercentage
    ? Number(condo.reserveFundPercentage.toString())
    : 10;

  return (
    <BudgetWizardClient
      condominiumId={condominiumId}
      defaultReserveFundPercentage={defaultReserveFundPercentage}
    />
  );
}
