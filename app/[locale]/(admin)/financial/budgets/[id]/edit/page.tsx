import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/src/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { getBudget } from "@/services/budget.service";
import { BudgetWizardClient } from "../../new/budget-wizard-client";

interface EditBudgetPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function EditBudgetPage({ params }: EditBudgetPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  // Fetch budget
  let budget: Awaited<ReturnType<typeof getBudget>> | null = null;
  try {
    budget = await getBudget(prisma, id);
  } catch {
    return redirect({ href: "/financial/budgets", locale });
  }

  if (!budget || budget.condominiumId !== condominiumId) {
    return redirect({ href: "/financial/budgets", locale });
  }

  // Only DRAFT budgets can be edited
  if (budget.status !== "DRAFT") {
    return redirect({ href: `/financial/budgets/${id}`, locale });
  }

  // Fetch the condominium's default reserve fund percentage for the wizard fallback
  const condominium = await prisma.condominium.findUnique({
    where: { id: condominiumId },
    select: { reserveFundPercentage: true },
  });
  const defaultReserveFundPercentage = Number(
    condominium?.reserveFundPercentage ?? 10,
  );

  const existingBudget = {
    id: budget.id,
    fiscalYear: budget.fiscalYear,
    ordinaryAnnualAmount: budget.ordinaryAnnualAmount.toString(),
    distributionMethod: budget.distributionMethod,
    installments: budget.installments,
    dueDayOfMonth: budget.dueDayOfMonth,
    penaltyEnabled: budget.penaltyEnabled,
    reserveFundPercentage: budget.reserveFundPercentage.toString(),
    notes: budget.notes,
  };

  return (
    <BudgetWizardClient
      condominiumId={condominiumId}
      defaultReserveFundPercentage={defaultReserveFundPercentage}
      existingBudget={existingBudget}
    />
  );
}
