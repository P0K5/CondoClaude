import { notFound } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import {
  getPaymentById,
  serializePaymentWithDetails,
  serializePaymentWithCharge,
} from "@/services/payment.service";
import { PaymentDetailClient } from "./payment-detail-client";
import { redirect } from "@/src/navigation";

interface PaymentDetailPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function PaymentDetailPage({
  params,
}: PaymentDetailPageProps) {
  const { locale, id } = await params;
  const session = await getServerSession();

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  const payment = await getPaymentById(prisma, id);

  if (!payment || payment.condominiumId !== condominiumId) {
    notFound();
  }

  // Get all payments with the same receipt number to show all charges covered.
  // `charge.parentCharge.quota` lets quota-less charges fall back to a
  // meaningful description (see lib/charge-description.ts, issue #263).
  const allPaymentsForReceipt = await prisma.payment.findMany({
    where: { receiptNumber: payment.receiptNumber, condominiumId },
    include: {
      charge: {
        include: {
          quota: true,
          parentCharge: {
            include: { quota: { select: { description: true } } },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  // Get audit logs for this payment
  const auditLogs = await prisma.auditLog.findMany({
    where: { entityType: "Payment", entityId: payment.receiptNumber },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { timestamp: "asc" },
  });

  return (
    <PaymentDetailClient
      payment={serializePaymentWithDetails(payment)}
      allPaymentsForReceipt={allPaymentsForReceipt.map(
        serializePaymentWithCharge,
      )}
      auditLogs={auditLogs}
    />
  );
}
