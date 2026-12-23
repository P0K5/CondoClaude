import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type { EmailType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils/currency";
import {
  getRevenueVsExpenses,
  getCollectionStatus,
  getReserveFundStatus,
} from "@/services/dashboard.service";
import {
  previousMonthRange,
  isSameUtcMonth,
  computeCollectionRate,
  allSendsSucceeded,
} from "@/services/monthly-summary.service";
import {
  sendEmailBatch,
  buildPortalUrl,
  type SendEmailParams,
  type MonthlySummaryEmailData,
  type Locale,
} from "@/services/email.service";

// GET /api/cron/monthly-summary
// Protected by CRON_SECRET — called by Vercel Cron on the 1st of each
// month at 08:00 UTC.
//
// For every condominium, aggregates the previous month's financial and
// operational stats (reusing services/dashboard.service.ts and
// services/reserve-fund.service.ts rather than re-deriving them) and
// emails a MonthlySummary to every ADMIN user of that condominium.
//
// NOTE: the schema has no "active condominium" flag today — every
// condominium row is processed. See the PR description for this call.

function capitalize(s: string): string {
  return s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function formatMonthName(date: Date, locale: Locale): string {
  const intlLocale = locale === "pt" ? "pt-PT" : "en-GB";
  const name = new Intl.DateTimeFormat(intlLocale, {
    month: "long",
    timeZone: "UTC",
  }).format(date);
  return capitalize(name);
}

export async function GET(request: Request) {
  // --- Auth check (same pattern as daily-financial-sweep) ---
  const authHeader = request.headers.get("authorization");
  const expectedToken = process.env.CRON_SECRET;
  if (!expectedToken || authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const { start: monthStart, end: monthEnd } = previousMonthRange(now);

  let condosProcessed = 0;
  let condosSkippedAlreadyRan = 0;
  let condosNoAdmins = 0;
  let emailsSent = 0;
  let emailsFailed = 0;
  const errors: string[] = [];

  const condos = await prisma.condominium.findMany({
    select: {
      id: true,
      name: true,
      address: true,
      lastMonthlySummarySentAt: true,
    },
  });

  for (const condo of condos) {
    try {
      if (
        condo.lastMonthlySummarySentAt &&
        isSameUtcMonth(condo.lastMonthlySummarySentAt, monthStart)
      ) {
        condosSkippedAlreadyRan++;
        continue;
      }

      const [
        revenueExpensePoints,
        collectionStatus,
        reserveFundStatus,
        admins,
        openTickets,
        resolvedTickets,
      ] = await Promise.all([
        getRevenueVsExpenses(prisma, condo.id, {
          start: monthStart,
          end: monthEnd,
        }),
        getCollectionStatus(prisma, condo.id, monthStart),
        getReserveFundStatus(prisma, condo.id),
        prisma.user.findMany({
          where: { condominiumId: condo.id, role: "ADMIN", isActive: true },
          select: { id: true, name: true, email: true, locale: true },
        }),
        prisma.ticket.count({
          where: {
            condominiumId: condo.id,
            status: { notIn: ["RESOLVED", "CLOSED"] },
          },
        }),
        prisma.ticket.count({
          where: {
            condominiumId: condo.id,
            status: "RESOLVED",
            resolvedAt: { gte: monthStart, lte: monthEnd },
          },
        }),
      ]);

      const point = revenueExpensePoints[0];
      const revenue = point?.revenue ?? new Prisma.Decimal(0);
      const expenses = point?.expenses ?? new Prisma.Decimal(0);
      const balance = revenue.sub(expenses);

      const totalCount =
        collectionStatus.paid.count +
        collectionStatus.pending.count +
        collectionStatus.overdue.count;
      const collectionRate = computeCollectionRate(
        collectionStatus.paid.count,
        totalCount,
      );

      if (admins.length === 0) {
        // Nothing to send — trivially "done" for this condo this month.
        await prisma.condominium.update({
          where: { id: condo.id },
          data: { lastMonthlySummarySentAt: now },
        });
        condosProcessed++;
        condosNoAdmins++;
        continue;
      }

      const sendItems: SendEmailParams[] = admins.map((admin) => {
        const locale: Locale = admin.locale === "en" ? "en" : "pt";
        const data: MonthlySummaryEmailData = {
          condominiumName: condo.name,
          condominiumAddress: condo.address ?? undefined,
          month: formatMonthName(monthStart, locale),
          year: monthStart.getUTCFullYear(),
          revenue: formatCurrency(Number(revenue), locale),
          expenses: formatCurrency(Number(expenses), locale),
          balance: formatCurrency(Number(balance), locale),
          collectionRate,
          paidCount: collectionStatus.paid.count,
          totalCount,
          pendingCount: collectionStatus.pending.count,
          pendingAmount: formatCurrency(
            Number(collectionStatus.pending.amount),
            locale,
          ),
          overdueCount: collectionStatus.overdue.count,
          overdueAmount: formatCurrency(
            Number(collectionStatus.overdue.amount),
            locale,
          ),
          openTickets,
          resolvedTickets,
          reserveFund: formatCurrency(
            Number(reserveFundStatus.balance),
            locale,
          ),
          reserveFundHealthy: reserveFundStatus.isCompliant,
          dashboardUrl: buildPortalUrl(locale, "/admin/financial/reports"),
        };
        return {
          to: admin.email,
          template: "MONTHLY_SUMMARY" as EmailType,
          locale,
          condominiumId: condo.id,
          recipientId: admin.id,
          data,
        };
      });

      const results = await sendEmailBatch(prisma, sendItems);
      emailsSent += results.filter((r) => r.success).length;
      emailsFailed += results.filter((r) => !r.success).length;
      for (const result of results) {
        if (!result.success) {
          errors.push(`Condo ${condo.id}: ${result.error ?? "Unknown error"}`);
        }
      }

      // See allSendsSucceeded's docstring: only mark "already ran this
      // month" when every admin's send succeeded, so a transient failure
      // leaves this condo eligible for a full retry next run instead of
      // being silently skipped for the rest of the month.
      if (allSendsSucceeded(results)) {
        await prisma.condominium.update({
          where: { id: condo.id },
          data: { lastMonthlySummarySentAt: now },
        });
      }
      condosProcessed++;
    } catch (err) {
      errors.push(
        `Condo ${condo.id} monthly summary failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log(
    `[cron/monthly-summary] condosProcessed=${condosProcessed} condosNoAdmins=${condosNoAdmins} emailsSent=${emailsSent} emailsFailed=${emailsFailed} errors=${errors.length}`,
  );

  return NextResponse.json({
    condosProcessed,
    condosSkippedAlreadyRan,
    condosNoAdmins,
    emailsSent,
    emailsFailed,
    errors,
  });
}
