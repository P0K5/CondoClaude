import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { getBudget } from '@/services/budget.service';
import { RevisionWizardClient } from './revision-wizard-client';

interface ReviseBudgetPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function ReviseBudgetPage({ params }: ReviseBudgetPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  // Fetch budget
  let budget: Awaited<ReturnType<typeof getBudget>> | null = null;
  try {
    budget = await getBudget(prisma, id);
  } catch {
    redirect(`/${locale}/financial/budgets`);
  }

  if (!budget || budget.condominiumId !== condominiumId) {
    redirect(`/${locale}/financial/budgets`);
  }

  // Only ACTIVE budgets can be revised
  if (budget.status !== 'ACTIVE') {
    redirect(`/${locale}/financial/budgets/${id}`);
  }

  const serialisedBudget = {
    id: budget.id,
    fiscalYear: budget.fiscalYear,
    ordinaryAnnualAmount: budget.ordinaryAnnualAmount.toString(),
    installments: budget.installments,
  };

  return (
    <RevisionWizardClient
      budget={serialisedBudget}
      locale={locale}
    />
  );
}
