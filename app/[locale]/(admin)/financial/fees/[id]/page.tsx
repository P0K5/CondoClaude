import { notFound, redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { getQuotaById } from '@/services/quota.service';
import { FeeDetailClient } from './fee-detail-client';

interface FeeDetailPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function FeeDetailPage({ params }: FeeDetailPageProps) {
  const { locale, id } = await params;
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  const quota = await getQuotaById(prisma, id);

  if (!quota || quota.condominiumId !== condominiumId) {
    notFound();
  }

  return (
    <FeeDetailClient
      quota={quota}
      locale={locale}
    />
  );
}
