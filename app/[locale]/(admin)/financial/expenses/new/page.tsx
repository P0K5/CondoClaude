import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { ExpenseForm } from './expense-form';

interface NewExpensePageProps {
  params: Promise<{ locale: string }>;
}

export default async function NewExpensePage({ params }: NewExpensePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  return <ExpenseForm locale={locale} />;
}
