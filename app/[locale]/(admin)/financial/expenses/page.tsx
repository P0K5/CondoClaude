import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { ExpensesClient } from './expenses-client';
import { getExpensesAction, getExpenseStatsAction, listSuppliersAction } from './actions';
import type { ExpenseFilter } from '@/services/expense.service';
import type { ExpenseCategory } from '@prisma/client';

interface ExpensesPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    category?: string;
    supplier?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}

export default async function ExpensesPage({ params, searchParams }: ExpensesPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  setRequestLocale(locale);

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const page = parseInt(resolvedSearch.page || '1', 10);
  const filters: ExpenseFilter = {};
  if (resolvedSearch.search) filters.search = resolvedSearch.search;
  if (resolvedSearch.category && resolvedSearch.category !== 'all') {
    filters.category = resolvedSearch.category as ExpenseCategory;
  }
  if (resolvedSearch.supplier && resolvedSearch.supplier !== 'all') {
    filters.supplier = resolvedSearch.supplier;
  }
  if (resolvedSearch.dateFrom) filters.dateFrom = new Date(resolvedSearch.dateFrom);
  if (resolvedSearch.dateTo) filters.dateTo = new Date(resolvedSearch.dateTo);

  const [expensesResult, statsResult, suppliersResult] = await Promise.all([
    getExpensesAction(filters, { page, pageSize: 20 }),
    getExpenseStatsAction(),
    listSuppliersAction(),
  ]);

  const expensesData =
    expensesResult.success ? expensesResult.data : null;
  const statsData =
    statsResult.success ? statsResult.data : null;
  const suppliersData =
    suppliersResult.success ? suppliersResult.data : [];

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Expenses"
        description="Track condominium spending"
        actions={
          <Link href={`/${locale}/financial/expenses/new`}>
            <Button>+ Add Expense</Button>
          </Link>
        }
      />
      <ExpensesClient
        data={expensesData}
        statsData={statsData}
        suppliers={suppliersData}
        currentPage={page}
        searchParams={{
          search: resolvedSearch.search || '',
          category: resolvedSearch.category || '',
          supplier: resolvedSearch.supplier || '',
          dateFrom: resolvedSearch.dateFrom || '',
          dateTo: resolvedSearch.dateTo || '',
        }}
      />
    </div>
  );
}
