import { notFound, redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { ExpenseDetailClient } from './expense-detail-client';
import { getExpenseByIdAction } from '../actions';

interface ExpenseDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
}

export default async function ExpenseDetailPage({ params }: ExpenseDetailPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const result = await getExpenseByIdAction(id);
  if (!result.success || !result.data) {
    notFound();
  }

  return <ExpenseDetailClient expense={result.data} locale={locale} />;
}
