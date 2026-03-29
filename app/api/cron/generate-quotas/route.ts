import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createQuotaWithCharges } from '@/services/quota.service';
import type { QuotaType, DistributionMethod } from '@prisma/client';
import { Prisma } from '@prisma/client';

// ---------------------------------------------------------------------------
// GET /api/cron/generate-quotas
// Protected by CRON_SECRET — called by Vercel Cron on the 1st of each month.
//
// 1. Generate new quotas for condominiums with recurring fees (idempotent).
// 2. Mark overdue charges (dueDate < today AND status = PENDING).
// ---------------------------------------------------------------------------

interface RecurringQuotaTemplate {
  id: string;
  condominiumId: string;
  type: QuotaType;
  description: string;
  totalAmount: Prisma.Decimal;
  distributionMethod: DistributionMethod;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  isRecurring: boolean;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export async function GET(request: Request) {
  // --- Auth check -----------------------------------------------------------
  const authHeader = request.headers.get('authorization');
  const expectedToken = process.env.CRON_SECRET;

  if (!expectedToken || authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const currentMonth = now.getUTCMonth(); // 0-based
  const currentYear = now.getUTCFullYear();

  let generated = 0;
  let skipped = 0;
  let overdueUpdated = 0;
  const errors: string[] = [];

  // --- Step 1: Generate recurring quotas ------------------------------------
  try {
    // Fetch all recurring quotas, most recent first
    const recurringQuotas: RecurringQuotaTemplate[] = await prisma.quota.findMany({
      where: { isRecurring: true },
      orderBy: { createdAt: 'desc' },
    });

    // Group by condominiumId — keep only the most recent recurring quota per condo
    const latestByCondoMap = new Map<string, RecurringQuotaTemplate>();

    for (const q of recurringQuotas) {
      if (!latestByCondoMap.has(q.condominiumId)) {
        latestByCondoMap.set(q.condominiumId, q);
      }
    }

    for (const [condominiumId, template] of latestByCondoMap) {
      try {
        // Idempotency key: condominiumId + month + year
        // Check if a quota already exists for this condo within the current month
        const periodStart = new Date(Date.UTC(currentYear, currentMonth, 1));
        const periodEnd = new Date(Date.UTC(currentYear, currentMonth + 1, 0)); // last day of month

        const existing = await prisma.quota.findFirst({
          where: {
            condominiumId,
            periodStart: { gte: periodStart },
            periodEnd: { lte: periodEnd },
          },
        });

        if (existing) {
          skipped++;
          continue;
        }

        // Determine due date: same day-of-month as the template, clamped to month
        const templateDueDay = new Date(template.dueDate).getUTCDate();
        const lastDayOfMonth = periodEnd.getUTCDate();
        const dueDay = Math.min(templateDueDay, lastDayOfMonth);
        const dueDate = new Date(Date.UTC(currentYear, currentMonth, dueDay));

        // Build description with updated month/year
        const description = `${template.type} - ${MONTH_NAMES[currentMonth]} ${currentYear}`;

        await createQuotaWithCharges(prisma, {
          condominiumId,
          type: template.type,
          description,
          totalAmount: Number(template.totalAmount),
          distributionMethod: template.distributionMethod,
          periodStart,
          periodEnd,
          dueDate,
          isRecurring: true,
        });

        generated++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`Condo ${condominiumId}: ${message}`);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`Failed to query recurring quotas: ${message}`);
  }

  // --- Step 2: Mark overdue charges -----------------------------------------
  try {
    const today = new Date(Date.UTC(currentYear, currentMonth, now.getUTCDate()));

    const result = await prisma.charge.updateMany({
      where: {
        dueDate: { lt: today },
        status: 'PENDING',
      },
      data: {
        status: 'OVERDUE',
      },
    });

    overdueUpdated = result.count;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`Failed to update overdue charges: ${message}`);
  }

  // --- Response -------------------------------------------------------------
  console.log(
    `[cron/generate-quotas] generated=${generated} skipped=${skipped} overdueUpdated=${overdueUpdated} errors=${errors.length}`,
  );

  return NextResponse.json({
    generated,
    skipped,
    overdueUpdated,
    errors,
  });
}
