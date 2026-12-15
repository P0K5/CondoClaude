import { notFound } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  getQuotaById,
  serializeQuotaWithCharges,
  serializeChargeAmounts,
} from "@/services/quota.service";
import { FeeDetailClient } from "./fee-detail-client";
import { redirect } from "@/src/navigation";
import type { SerializedRelatedCharge } from "./fee-detail-client";

type RelatedCharge = Prisma.ChargeGetPayload<{
  include: { unit: { include: { currentOwner: true } } };
}>;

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
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  const quota = await getQuotaById(prisma, id);

  if (!quota || quota.condominiumId !== condominiumId) {
    notFound();
  }

  // Fetch penalty and adjustment charges spawned from this fee's charges
  const chargeIds = quota.charges.map((c) => c.id);

  const relatedCharges = await prisma.charge.findMany({
    where: {
      parentChargeId: { in: chargeIds },
      kind: { in: ["PENALTY", "ADJUSTMENT"] },
    },
    include: {
      unit: { include: { currentOwner: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const serializedRelated: SerializedRelatedCharge[] = (
    relatedCharges as RelatedCharge[]
  ).map((c) => {
    const { amount, paidAmount } = serializeChargeAmounts(c);
    return {
      id: c.id,
      kind: c.kind,
      unitId: c.unitId,
      unit: {
        identifier: c.unit.identifier,
        currentOwner: c.unit.currentOwner
          ? { name: c.unit.currentOwner.name }
          : null,
      },
      parentChargeId: c.parentChargeId ?? null,
      amount,
      paidAmount,
      status: c.status,
      dueDate: c.dueDate.toISOString(),
      createdAt: c.createdAt.toISOString(),
    };
  });

  return (
    <FeeDetailClient
      quota={serializeQuotaWithCharges(quota)}
      relatedCharges={serializedRelated}
    />
  );
}
