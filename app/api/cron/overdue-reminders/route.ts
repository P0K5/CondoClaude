import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { translate } from "@/lib/translate";
import { describeCharge } from "@/lib/charge-description";
import { formatCurrency } from "@/lib/utils/currency";
import { isPenaltyEnabledForCharge } from "@/services/charge-penalty.service";
import {
  groupOverdueChargesByOwner,
  daysOverdue,
  type ChargeForReminderGrouping,
} from "@/services/overdue-reminders.service";
import {
  sendEmailBatch,
  buildPortalUrl,
  type SendEmailParams,
  type ReminderEmailData,
  type Locale,
} from "@/services/email.service";
import type { EmailType } from "@prisma/client";

// GET /api/cron/overdue-reminders
// Protected by CRON_SECRET — called by Vercel Cron daily at 09:00 UTC
//
// Sends one PaymentReminder email per unit owner, aggregating every charge
// of theirs that `daily-financial-sweep` has already marked OVERDUE. This
// cron never changes a Charge's status or creates PENALTY charges itself —
// see issue #64's "Update (2026-12-18)".

export async function GET(request: Request) {
  // --- Auth check (same pattern as daily-financial-sweep) ---
  const authHeader = request.headers.get("authorization");
  const expectedToken = process.env.CRON_SECRET;
  if (!expectedToken || authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  // Use UTC date components for consistency with daily-financial-sweep.
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  let chargesConsidered = 0;
  let chargesSkippedNoOwnerOrOptOut = 0;
  let ownersNotified = 0;
  let emailsSent = 0;
  let emailsFailed = 0;
  const errors: string[] = [];

  try {
    // Already-OVERDUE charges that haven't had a reminder sent yet today.
    const overdueCharges = (await prisma.charge.findMany({
      where: {
        status: "OVERDUE",
        OR: [
          { lastReminderSentAt: null },
          { lastReminderSentAt: { lt: today } },
        ],
      },
      include: {
        quota: { select: { description: true, penaltyEnabled: true } },
        parentCharge: {
          select: {
            quota: { select: { description: true, penaltyEnabled: true } },
          },
        },
        condominium: { select: { id: true, name: true, address: true } },
        unit: {
          select: {
            currentOwner: {
              select: {
                id: true,
                name: true,
                email: true,
                locale: true,
                overdueReminderOptOut: true,
              },
            },
          },
        },
      },
    })) satisfies ChargeForReminderGrouping[];

    chargesConsidered = overdueCharges.length;

    // The WHERE clause above already restricts to charges that haven't had
    // a reminder sent today (see shouldSendReminderToday's docstring for
    // the exact rule this mirrors) — group what's left by owner.
    const groups = groupOverdueChargesByOwner(overdueCharges);
    chargesSkippedNoOwnerOrOptOut =
      overdueCharges.length -
      groups.reduce((sum, group) => sum + group.charges.length, 0);

    const sendItems: SendEmailParams[] = [];
    // Track which charge ids belong to which owner, so we only mark
    // lastReminderSentAt for charges whose email actually sent.
    const chargeIdsByOwnerIndex: string[][] = [];

    for (const group of groups) {
      const locale: Locale = group.owner.locale === "en" ? "en" : "pt";
      const tCharge = await translate.getTranslations({
        locale,
        namespace: "payments.charge",
      });

      // Accumulate in Decimal, not native float — summing many charges'
      // Number(outstanding) values risks binary-float drift that a single
      // display-time conversion doesn't. Converted to Number only once,
      // at the formatCurrency call below (formatCurrency itself only
      // accepts number today; see #330 for making it Decimal-aware
      // end-to-end).
      let totalOutstanding = new Prisma.Decimal(0);
      const overdueChargeLines: ReminderEmailData["overdueCharges"] = [];

      for (const charge of group.charges) {
        const outstanding = charge.amount.sub(charge.paidAmount);
        totalOutstanding = totalOutstanding.add(outstanding);
        const penaltyEnabled = await isPenaltyEnabledForCharge(prisma, charge);

        overdueChargeLines.push({
          label: describeCharge(charge, tCharge),
          amount: formatCurrency(Number(outstanding), locale),
          daysOverdue: daysOverdue(charge.dueDate, today),
          penaltyEnabled,
        });
      }

      const data: ReminderEmailData = {
        recipientName: group.owner.name,
        condominiumName: group.condominiumName,
        condominiumAddress: group.condominiumAddress ?? undefined,
        overdueCharges: overdueChargeLines,
        totalOverdue: formatCurrency(Number(totalOutstanding), locale),
        portalUrl: buildPortalUrl(locale, "/financial/payments"),
      };

      sendItems.push({
        to: group.owner.email,
        template: "REMINDER" as EmailType,
        locale,
        condominiumId: group.condominiumId,
        recipientId: group.owner.id,
        data,
      });
      chargeIdsByOwnerIndex.push(group.charges.map((c) => c.id));
    }

    const results = sendItems.length
      ? await sendEmailBatch(prisma, sendItems)
      : [];

    // `results[i]`/`groups[i]`/`chargeIdsByOwnerIndex[i]` line up by
    // construction: `sendItems` and `chargeIdsByOwnerIndex` were each
    // pushed exactly once per `groups` entry in the loop above (same
    // length, same order), and `sendEmailBatch` is a straight sequential
    // `for` loop that always returns one result per input item in order
    // (services/email.service.ts) — never fewer/reordered.
    const successfulChargeIds: string[] = [];
    for (let i = 0; i < results.length; i++) {
      const result = results[i]!;
      if (result.success) {
        emailsSent++;
        ownersNotified++;
        successfulChargeIds.push(...chargeIdsByOwnerIndex[i]!);
      } else {
        emailsFailed++;
        errors.push(
          `Owner ${groups[i]!.owner.id}: ${result.error ?? "Unknown error"}`,
        );
      }
    }

    if (successfulChargeIds.length > 0) {
      await prisma.charge.updateMany({
        where: { id: { in: successfulChargeIds } },
        data: { lastReminderSentAt: now },
      });
    }
  } catch (err) {
    errors.push(
      `Overdue reminders run failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  console.log(
    `[cron/overdue-reminders] chargesConsidered=${chargesConsidered} ownersNotified=${ownersNotified} emailsSent=${emailsSent} emailsFailed=${emailsFailed} errors=${errors.length}`,
  );

  return NextResponse.json({
    chargesConsidered,
    chargesSkippedNoOwnerOrOptOut,
    ownersNotified,
    emailsSent,
    emailsFailed,
    errors,
  });
}
