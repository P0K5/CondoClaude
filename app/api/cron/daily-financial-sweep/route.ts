import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import type { AuditAction } from "@prisma/client";
import {
  sendEmail,
  buildPortalUrl,
  type Locale,
  type PenaltyAppliedEmailData,
} from "@/services/email.service";
import {
  describeCharge,
  type ChargeForDescription,
} from "@/lib/charge-description";
import { translate } from "@/lib/translate";

// GET /api/cron/daily-financial-sweep
// Protected by CRON_SECRET — called by Vercel Cron daily at 06:00 UTC
//
// 1. Mark PENDING/PARTIAL charges as OVERDUE when past dueDate (skip PENALTY kind)
// 2. Materialize penalty charges for qualifying OVERDUE charges (idempotent)

function resolveLocale(userLocale: string | null | undefined): Locale {
  return userLocale === "en" ? "en" : "pt";
}

function formatEuro(amount: Prisma.Decimal): string {
  return `€ ${amount.toFixed(2).replace(".", ",")}`;
}

function formatDateDDMMYYYY(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

export async function GET(request: Request) {
  // --- Auth check (same pattern as old route) ---
  const authHeader = request.headers.get("authorization");
  const expectedToken = process.env.CRON_SECRET;
  if (!expectedToken || authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  // use UTC date components for consistency
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  let overdueUpdated = 0;
  let penaltiesCreated = 0;
  const errors: string[] = [];

  // --- Step 1: OVERDUE sweep ---
  // Mark PENDING/PARTIAL charges as OVERDUE where dueDate < today AND kind != PENALTY
  try {
    const result = await prisma.charge.updateMany({
      where: {
        dueDate: { lt: today },
        status: { in: ["PENDING", "PARTIAL"] },
        kind: { not: "PENALTY" },
      },
      data: { status: "OVERDUE" },
    });
    overdueUpdated = result.count;
  } catch (err) {
    errors.push(
      `OVERDUE sweep failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // --- Step 2: Penalty sweep ---
  try {
    // Find all condos with penalty config set
    const condos = await prisma.condominium.findMany({
      where: {
        penaltyType: { not: null },
        penaltyValue: { gt: 0 },
      },
      select: {
        id: true,
        name: true,
        address: true,
        penaltyGracePeriodDays: true,
        penaltyType: true,
        penaltyValue: true,
      },
    });

    for (const condo of condos) {
      try {
        const graceMs =
          (condo.penaltyGracePeriodDays ?? 0) * 24 * 60 * 60 * 1000;
        const cutoff = new Date(today.getTime() - graceMs);

        // Find qualifying OVERDUE charges:
        // - kind = BUDGET or ADJUSTMENT
        // - status = OVERDUE
        // - dueDate + gracePeriod < today (i.e., dueDate < cutoff)
        // - No existing PENALTY child charge (idempotency guard)
        const overdueCharges = await prisma.charge.findMany({
          where: {
            condominiumId: condo.id,
            kind: { in: ["BUDGET", "ADJUSTMENT"] },
            status: "OVERDUE",
            dueDate: { lt: cutoff },
            childCharges: {
              none: { kind: "PENALTY" },
            },
          },
          include: {
            quota: { select: { penaltyEnabled: true, description: true } },
            unit: {
              select: {
                currentOwner: {
                  select: { id: true, name: true, email: true, locale: true },
                },
              },
            },
          },
        });

        for (const charge of overdueCharges) {
          // Check penaltyEnabled:
          // - BUDGET charges: check charge.quota.penaltyEnabled
          // - ADJUSTMENT charges (quotaId may be null): if quotaId is null, walk parentChargeId
          let penaltyEnabled = false;
          if (charge.quota) {
            penaltyEnabled = charge.quota.penaltyEnabled;
          } else if (charge.kind === "ADJUSTMENT") {
            // Walk parent charge to find the quota
            if (charge.parentChargeId) {
              const parent = await prisma.charge.findUnique({
                where: { id: charge.parentChargeId },
                include: { quota: { select: { penaltyEnabled: true } } },
              });
              penaltyEnabled = parent?.quota?.penaltyEnabled ?? true; // default true for rare edge case
            } else {
              penaltyEnabled = true; // rare edge case per spec
            }
          }

          if (!penaltyEnabled) continue;

          // Compute penalty amount
          let penaltyAmount: Prisma.Decimal;
          const outstanding = charge.amount.sub(charge.paidAmount);
          if (condo.penaltyType === "PERCENTAGE") {
            penaltyAmount = outstanding
              .mul(condo.penaltyValue)
              .div(100)
              .toDecimalPlaces(2);
          } else {
            // FLAT
            penaltyAmount = new Prisma.Decimal(condo.penaltyValue);
          }

          if (penaltyAmount.lte(0)) continue;

          // Create PENALTY charge (dueDate = today, status = OVERDUE — due immediately and unpaid)
          const penaltyCharge = await prisma.charge.create({
            data: {
              condominiumId: condo.id,
              quotaId: null,
              parentChargeId: charge.id,
              unitId: charge.unitId,
              kind: "PENALTY",
              amount: penaltyAmount,
              paidAmount: new Prisma.Decimal(0),
              status: "OVERDUE",
              dueDate: today,
            },
          });

          // Write AuditLog — userId is null for system-generated (cron) actions
          await prisma.auditLog.create({
            data: {
              action: "PENALTY_CHARGED" as AuditAction,
              entityType: "Charge",
              entityId: penaltyCharge.id,
              userId: null,
              condominiumId: condo.id,
              details: {
                parentChargeId: charge.id,
                unitId: charge.unitId,
                penaltyAmount: penaltyAmount.toFixed(2),
                penaltyType: condo.penaltyType,
                penaltyValue: String(condo.penaltyValue),
              },
            },
          });

          penaltiesCreated++;

          // Notify the unit's current owner — non-blocking: wrapped in its
          // own try/catch so a send failure for THIS unit never aborts the
          // loop over the rest of overdueCharges (issue #326's explicit
          // requirement for this cron route).
          try {
            const owner = charge.unit.currentOwner;
            if (owner?.email) {
              const locale = resolveLocale(owner.locale);
              const tCharge = await translate.getTranslations({
                locale,
                namespace: "payments.charge",
              });
              const chargeForDescription: ChargeForDescription = {
                kind: charge.kind,
                quota: charge.quota
                  ? { description: charge.quota.description }
                  : null,
                parentCharge: null,
              };
              const originalLabel = describeCharge(
                chargeForDescription,
                tCharge,
              );
              const totalNowDue = outstanding.add(penaltyAmount);

              const data: PenaltyAppliedEmailData = {
                recipientName: owner.name,
                condominiumName: condo.name,
                condominiumAddress: condo.address || undefined,
                originalCharge: {
                  label: originalLabel,
                  amount: formatEuro(outstanding),
                  dueDate: formatDateDDMMYYYY(charge.dueDate),
                },
                penaltyAmount: formatEuro(penaltyAmount),
                totalNowDue: formatEuro(totalNowDue),
                portalUrl: buildPortalUrl(locale, "/financial/payments"),
              };

              await sendEmail(prisma, {
                to: owner.email,
                template: "PENALTY_APPLIED",
                locale,
                condominiumId: condo.id,
                recipientId: owner.id,
                data,
              });
            }
          } catch (emailErr) {
            console.error(
              `[cron/daily-financial-sweep] Failed to send PenaltyApplied for charge ${charge.id}:`,
              emailErr,
            );
          }
        }
      } catch (err) {
        errors.push(
          `Condo ${condo.id} penalty sweep failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  } catch (err) {
    errors.push(
      `Penalty sweep failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  console.log(
    `[cron/daily-financial-sweep] overdueUpdated=${overdueUpdated} penaltiesCreated=${penaltiesCreated} errors=${errors.length}`,
  );

  return NextResponse.json({ overdueUpdated, penaltiesCreated, errors });
}
