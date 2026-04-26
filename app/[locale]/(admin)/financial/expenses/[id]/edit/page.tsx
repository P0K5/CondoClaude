import { notFound, redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { ExpenseForm } from '../../new/expense-form';
import { getExpenseByIdAction } from '../../actions';

interface EditExpensePageProps {
  params: Promise<{ locale: string; id: string }>;
}

export default async function EditExpensePage({ params }: EditExpensePageProps) {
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

  return <ExpenseForm locale={locale} expense={result.data} />;
}
