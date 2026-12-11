import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { PageHeader } from '@/components/common/PageHeader';
import { PaymentsClient } from './payments-client';
import { getPaymentsAction, getPaymentKPIsAction } from './actions';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import type { PaymentFilter } from '@/services/payment.service';
import type { PaymentMethod } from '@prisma/client';

interface PaymentsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    unit?: string;
    method?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}

export default async function PaymentsPage({
  params,
  searchParams,
}: PaymentsPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  setRequestLocale(locale);
  const t = await getTranslations('payments');

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;
  const page = parseInt(resolvedSearch.page || '1', 10);
  const search = resolvedSearch.search || '';
  const unitFilter = resolvedSearch.unit || '';
  const methodFilter = resolvedSearch.method || '';
  const dateFromFilter = resolvedSearch.dateFrom || '';
  const dateToFilter = resolvedSearch.dateTo || '';

  // Build filters
  const filters: PaymentFilter = {};

  if (search) {
    filters.search = search;
  }

  if (unitFilter && unitFilter !== 'all') {
    filters.unitId = unitFilter;
  }

  if (methodFilter && methodFilter !== 'all') {
    // methodFilter comes from a query param constrained to the dropdown's
    // own PaymentMethod options (see payments-client.tsx).
    filters.method = methodFilter as PaymentMethod;
  }

  if (dateFromFilter) {
    filters.dateFrom = new Date(dateFromFilter);
  }

  if (dateToFilter) {
    filters.dateTo = new Date(dateToFilter);
  }

  let paymentsData;
  let kpiData;

  try {
    [paymentsData, kpiData] = await Promise.all([
      getPaymentsAction(condominiumId, filters, {
        page,
        pageSize: 20,
      }),
      getPaymentKPIsAction(condominiumId),
    ]);
  } catch (error) {
    console.error('Failed to load payments:', error);
    paymentsData = null;
    kpiData = null;
  }

  const paymentsResult =
    paymentsData && 'success' in paymentsData && paymentsData.success
      ? paymentsData.data
      : null;

  const kpiResult =
    kpiData && 'success' in kpiData && kpiData.success ? kpiData.data : null;

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t('listing.title')}
        description={t('listing.description')}
        actions={
          <Link href={`/${locale}/financial/payments/new`}>
            <Button>{t('listing.createButton')}</Button>
          </Link>
        }
      />
      <PaymentsClient
        data={paymentsResult}
        kpiData={kpiResult}
        currentPage={page}
        condominiumId={condominiumId}
        searchParams={{
          search,
          unit: unitFilter,
          method: methodFilter,
          dateFrom: dateFromFilter,
          dateTo: dateToFilter,
        }}
      />
    </div>
  );
}
