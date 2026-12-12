import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { ExpenseForm } from './expense-form';
import { redirect } from '@/src/navigation';

interface NewExpensePageProps {
  params: Promise<{ locale: string }>;
}

export default async function NewExpensePage({ params }: NewExpensePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    return redirect({ href: '/auth/signin', locale });
  }

  return <ExpenseForm />;
}
