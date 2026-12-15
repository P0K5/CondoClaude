import { notFound } from "next/navigation";
import { redirect } from "@/src/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { getUnitById, serializeUnit } from "@/services/unit.service";
import { getUsers, serializeUserWithUnits } from "@/services/user.service";
import { getCreditBalance, listCreditEntries } from "@/services/credit.service";
import { UnitDetailClient } from "./unit-detail-client";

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
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  const [unit, ownerHistory, usersData, creditBalance, creditEntries] =
    await Promise.all([
      getUnitById(prisma, id),
      prisma.unitOwnerHistory.findMany({
        where: { unitId: id },
        include: {
          previousOwner: true,
          newOwner: true,
        },
        orderBy: { changedAt: "desc" },
      }),
      getUsers(prisma, condominiumId, {}, { page: 1, pageSize: 100 }),
      getCreditBalance(prisma, id),
      listCreditEntries(prisma, id),
    ]);

  if (!unit || unit.condominiumId !== condominiumId) {
    notFound();
  }

  // Serialize Decimal amounts and unit fields for client transport
  const serializedUnit = serializeUnit(unit);
  const serializedCreditBalance = creditBalance.toString();
  const serializedCreditEntries = creditEntries.map((entry) => ({
    ...entry,
    amount: entry.amount.toString(),
  }));
  const serializedUsers = usersData.users.map(serializeUserWithUnits);

  return (
    <UnitDetailClient
      unit={serializedUnit}
      ownerHistory={ownerHistory}
      availableUsers={serializedUsers}
      creditBalance={serializedCreditBalance}
      creditEntries={serializedCreditEntries}
      locale={locale}
    />
  );
}
