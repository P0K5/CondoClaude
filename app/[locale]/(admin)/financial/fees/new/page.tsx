import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { FeeWizardClient } from './fee-wizard-client';

interface NewFeePageProps {
  params: Promise<{
    locale: string;
  }>;
}

export default async function NewFeePage({ params }: NewFeePageProps) {
  const { locale } = await params;
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  return (
    <FeeWizardClient
      condominiumId={condominiumId}
      locale={locale}
    />
  );
}
