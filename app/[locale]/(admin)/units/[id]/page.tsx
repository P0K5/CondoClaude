import { notFound, redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { getUnitById } from '@/services/unit.service';
import { getUsers } from '@/services/user.service';
import { UnitDetailClient } from './unit-detail-client';

interface UnitDetailPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function UnitDetailPage({ params }: UnitDetailPageProps) {
  const { locale, id } = await params;
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  const condominiumId = session.user.condominiumId;

  const [unit, ownerHistory, usersData] = await Promise.all([
    getUnitById(prisma, id),
    prisma.unitOwnerHistory.findMany({
      where: { unitId: id },
      include: {
        previousOwner: true,
        newOwner: true,
      },
      orderBy: { changedAt: 'desc' },
    }),
    getUsers(prisma, condominiumId, {}, { page: 1, pageSize: 100 }),
  ]);

  if (!unit || unit.condominiumId !== condominiumId) {
    notFound();
  }

  return (
    <UnitDetailClient
      unit={unit}
      ownerHistory={ownerHistory}
      availableUsers={usersData.users}
      locale={locale}
    />
  );
}
