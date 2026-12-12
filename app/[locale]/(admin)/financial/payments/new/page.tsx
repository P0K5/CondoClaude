import { getServerSession } from '@/lib/auth/session';
import { PaymentFormClient } from './payment-form-client';
import { getUnitsForPaymentAction } from '../actions';
import { redirect } from '@/src/navigation';

interface NewPaymentPageProps {
  params: Promise<{
    locale: string;
  }>;
  searchParams: Promise<{
    unitId?: string;
    chargeId?: string;
  }>;
}

export default async function NewPaymentPage({
  params,
  searchParams,
}: NewPaymentPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);

  if (!session?.user?.condominiumId) {
    return redirect({ href: '/auth/signin', locale });
  }

  const condominiumId = session.user.condominiumId;

  // Pre-fetch units server-side to avoid client-side waterfall
  const unitsResult = await getUnitsForPaymentAction(condominiumId);
  const units = unitsResult.success ? unitsResult.data : [];

  return (
    <PaymentFormClient
      condominiumId={condominiumId}
      initialUnits={units}
      preselectedUnitId={resolvedSearch.unitId}
      preselectedChargeId={resolvedSearch.chargeId}
    />
  );
}
