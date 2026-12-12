import { redirect } from '@/src/navigation';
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
    return redirect({ href: '/auth/signin', locale });
  }

  const condominiumId = session.user.condominiumId;

  return (
    <FeeWizardClient
      condominiumId={condominiumId}
    />
  );
}
