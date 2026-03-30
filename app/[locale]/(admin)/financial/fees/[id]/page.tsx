import { notFound, redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { getQuotaById } from '@/services/quota.service';
import { FeeDetailClient } from './fee-detail-client';

interface FeeDetailPageProps {
  params: {
    locale: string;
    id: string;
  };
}

export default async function FeeDetailPage({ params }: FeeDetailPageProps) {
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  const quota = await getQuotaById(prisma, params.id);

  if (!quota || quota.condominiumId !== condominiumId) {
    notFound();
  }

  return (
    <FeeDetailClient
      quota={quota}
      locale={params.locale}
    />
  );
}
