import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { FeeWizardClient } from './fee-wizard-client';

interface NewFeePageProps {
  params: {
    locale: string;
  };
}

export default async function NewFeePage({ params }: NewFeePageProps) {
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  return (
    <FeeWizardClient
      condominiumId={condominiumId}
      locale={params.locale}
    />
  );
}
