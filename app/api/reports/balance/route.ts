/**
 * GET /api/reports/balance
 *
 * Financial reports endpoint. Supports three report types:
 *  - balance-sheet  — aggregated revenue/expense balance sheet
 *  - payment-list   — flat list of payments with charge kind
 *  - expense-list   — flat list of expenses
 *
 * Query params:
 *  - type: "balance-sheet" | "payment-list" | "expense-list"  (required)
 *  - startDate: ISO date string (required, e.g. "2026-01-01")
 *  - endDate:   ISO date string (required, e.g. "2026-12-31")
 *  - format: "json" | "pdf" | "csv"  (default: "json")
 *
 * Auth: ADMIN only (session.user.role === 'ADMIN').
 * Multi-tenant: uses session.user.condominiumId.
 *
 * Response:
 *  - json: 200 JSON
 *  - pdf:  200 application/pdf (attachment)
 *  - csv:  200 text/csv with UTF-8 BOM (attachment)
 *  - 400 on invalid params
 *  - 401 on unauthenticated
 *  - 403 on non-ADMIN
 */

import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import {
  getBalanceSheet,
  getPaymentList,
  getExpenseList,
  getBudgetExecutionReport,
} from "@/services/reports.service";
import { BalanceSheetPDF } from "@/components/pdf/balance-sheet-template";
import type { BalanceSheetPDFProps } from "@/components/pdf/balance-sheet-template";
import {
  BudgetExecutionPDF,
  type BudgetExecutionPDFProps,
} from "@/components/pdf/budget-execution-template";
import React from "react";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * `@react-pdf/renderer` ships ESM-only (`"type": "module"`, no CJS build).
 * Next.js treats it as a server-external package (see the default list in
 * `node_modules/next/dist/lib/server-external-packages.jsonc`) and expects
 * `require()`, but `require()`-ing an ESM-only package is unsafe — it broke
 * both `next dev` and the PDF export routes (#298). A dynamic `import()`
 * works for both ESM and CJS and is cached by Node after the first call.
 *
 * `renderToStream`'s real type takes `ReactElement<DocumentProps>` (a
 * literal `<Document>` element), but every call site below passes
 * `React.createElement(<CustomPDFComponent>, props)` — a wrapper that
 * renders a `<Document>` at its root but has no property in common with
 * `DocumentProps`, which TypeScript's weak-type check rejects outright (not
 * just a mismatch — these specific two types can never satisfy each other
 * without a cast on one side). The `require()` call this replaces sidestepped
 * that the same way: its result is untyped (`any`), and `any` always allows
 * a single, direct cast to whatever shape the caller needs. `import()`,
 * unlike `require()`, is fully typed, so `any` is restored explicitly here
 * to keep that same single-cast shape instead of fighting the weak-type
 * check with a second, unrelated assertion.
 */
async function loadRenderToStream(): Promise<
  (doc: unknown) => Promise<NodeJS.ReadableStream>
> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("@react-pdf/renderer");
  return mod.renderToStream as (doc: unknown) => Promise<NodeJS.ReadableStream>;
}

const REPORT_TYPES = [
  "balance-sheet",
  "payment-list",
  "expense-list",
  "budget-execution",
] as const;
type ReportType = (typeof REPORT_TYPES)[number];

/**
 * Format a Decimal (or number string) as Portuguese currency: "€ 1.234,56"
 */
function formatAmount(value: { toString(): string }): string {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(Number(value.toString()));
}

/**
 * Format Adjustments with explicit sign using U+2212 minus sign.
 * "+€ 120,00" or "−€ 45,00"
 */
function formatAdjustment(value: { toString(): string }): string {
  const num = Number(value.toString());
  const abs = new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(Math.abs(num));
  if (num < 0) return `−${abs}`;
  return `+${abs}`;
}

/**
 * Format a date as DD/MM/YYYY.
 */
function formatDate(date: Date): string {
  return date.toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Format a period label: "January to December 2026"
 */
function formatPeriodLabel(start: Date, end: Date): string {
  const startLabel = start.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  if (startLabel === endLabel) return startLabel;
  return `${startLabel} to ${endLabel}`;
}

/**
 * Escape a CSV field: wrap in quotes if it contains comma, quote, or newline.
 */
function csvField(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const CSV_SEP = ",";
const UTF8_BOM = "﻿";

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(request: Request) {
  // 1. Auth
  const session = await getServerSession();

  if (!session?.user?.id || !session.user.role) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (session.user.role !== "ADMIN") {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  const condominiumId = session.user.condominiumId;
  if (!condominiumId) {
    return new Response(JSON.stringify({ error: "No condominium assigned" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 2. Parse query params
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") as ReportType | null;
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");
  const fiscalYearStr = searchParams.get("fiscalYear");
  const format = searchParams.get("format") ?? "json";

  // 3. Validate params
  if (!type || !REPORT_TYPES.includes(type)) {
    return new Response(
      JSON.stringify({
        error: `Invalid type. Must be one of: ${REPORT_TYPES.join(", ")}`,
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  if (!["json", "pdf", "csv"].includes(format)) {
    return new Response(
      JSON.stringify({ error: "format must be json, pdf, or csv" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  // budget-execution uses fiscalYear; other types use startDate/endDate
  if (type === "budget-execution") {
    if (!fiscalYearStr || isNaN(parseInt(fiscalYearStr, 10))) {
      return new Response(
        JSON.stringify({
          error: "fiscalYear (YYYY) is required for budget-execution reports",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
  } else {
    if (!startDateStr || !endDateStr) {
      return new Response(
        JSON.stringify({ error: "startDate and endDate are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
  }

  const startDate = startDateStr ? new Date(startDateStr) : new Date();
  const endDate = endDateStr ? new Date(endDateStr) : new Date();

  if (type !== "budget-execution") {
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return new Response(
        JSON.stringify({
          error: "Invalid date format. Use ISO 8601 (YYYY-MM-DD)",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    if (startDate >= endDate) {
      return new Response(
        JSON.stringify({ error: "startDate must be before endDate" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
  }

  // 4. Fetch data and return response based on type + format
  try {
    if (type === "balance-sheet") {
      const data = await getBalanceSheet(
        prisma,
        condominiumId,
        startDate,
        endDate,
      );

      if (format === "json") {
        // Serialize Decimal values to strings for JSON transport
        return new Response(
          JSON.stringify({
            ...data,
            revenue: {
              ordinaryFees: data.revenue.ordinaryFees.toString(),
              extraordinaryFees: data.revenue.extraordinaryFees.toString(),
              reserveFundContributions:
                data.revenue.reserveFundContributions.toString(),
              penaltyIncome: data.revenue.penaltyIncome.toString(),
              adjustments: data.revenue.adjustments.toString(),
              total: data.revenue.total.toString(),
            },
            expenses: data.expenses.map((e) => ({
              category: e.category,
              amount: e.amount.toString(),
            })),
            totalExpenses: data.totalExpenses.toString(),
            netBalance: data.netBalance.toString(),
            reserveFundBalance: data.reserveFundBalance.toString(),
            startDate: data.startDate.toISOString(),
            endDate: data.endDate.toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (format === "pdf") {
        const periodLabel = formatPeriodLabel(startDate, endDate);
        const generatedDate = formatDate(new Date());

        const revenueLines: BalanceSheetPDFProps["revenueLines"] = [
          {
            label: "Ordinary Fees Collected / Quotas Ordinárias",
            amount: formatAmount(data.revenue.ordinaryFees),
          },
          {
            label: "Extraordinary Fees / Quotas Extraordinárias",
            amount: formatAmount(data.revenue.extraordinaryFees),
          },
          {
            label: "Reserve Fund Contributions / Fundo de Reserva",
            amount: formatAmount(data.revenue.reserveFundContributions),
          },
          {
            label: "Penalty Income / Penalidades",
            amount: formatAmount(data.revenue.penaltyIncome),
          },
          {
            label: "Adjustments / Ajustes",
            amount: formatAdjustment(data.revenue.adjustments),
          },
        ];

        const expenseLines: BalanceSheetPDFProps["expenseLines"] =
          data.expenses.map((e) => ({
            category: e.category,
            amount: formatAmount(e.amount),
          }));

        const pdfProps: BalanceSheetPDFProps = {
          condominiumName: "", // populated below
          condominiumAddress: "",
          periodLabel,
          generatedDate,
          revenueLines,
          totalRevenue: formatAmount(data.revenue.total),
          expenseLines,
          totalExpenses: formatAmount(data.totalExpenses),
          netBalance: formatAmount(data.netBalance),
          reserveFundBalance: formatAmount(data.reserveFundBalance),
        };

        // Fetch condominium name/address for header
        const condo = await prisma.condominium.findUnique({
          where: { id: condominiumId },
          select: { name: true, address: true, nif: true },
        });

        pdfProps.condominiumName = condo?.name ?? "";
        pdfProps.condominiumAddress = condo?.address ?? "";
        pdfProps.condominiumNif = condo?.nif ?? undefined;

        const element = React.createElement(BalanceSheetPDF, pdfProps);
        const renderToStream = await loadRenderToStream();
        const stream = await renderToStream(element);
        const filename = `balance-sheet-${startDateStr}-${endDateStr}.pdf`;

        return new Response(stream as unknown as ReadableStream, {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      }

      if (format === "csv") {
        const lines: string[] = [
          // Revenue section
          [
            csvField("Section"),
            csvField("Item"),
            csvField("Amount (EUR)"),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Ordinary Fees Collected"),
            csvField(data.revenue.ordinaryFees.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Extraordinary Fees Collected"),
            csvField(data.revenue.extraordinaryFees.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Reserve Fund Contributions"),
            csvField(data.revenue.reserveFundContributions.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Penalty Income"),
            csvField(data.revenue.penaltyIncome.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Adjustments"),
            csvField(data.revenue.adjustments.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("REVENUE"),
            csvField("Total Revenue"),
            csvField(data.revenue.total.toFixed(2)),
          ].join(CSV_SEP),
          // Expense rows
          ...data.expenses.map((e) =>
            [
              csvField("EXPENSES"),
              csvField(e.category),
              csvField(e.amount.toFixed(2)),
            ].join(CSV_SEP),
          ),
          [
            csvField("EXPENSES"),
            csvField("Total Expenses"),
            csvField(data.totalExpenses.toFixed(2)),
          ].join(CSV_SEP),
          // Totals
          [
            csvField("SUMMARY"),
            csvField("Net Balance"),
            csvField(data.netBalance.toFixed(2)),
          ].join(CSV_SEP),
          [
            csvField("SUMMARY"),
            csvField("Reserve Fund Balance"),
            csvField(data.reserveFundBalance.toFixed(2)),
          ].join(CSV_SEP),
        ];

        const csvContent = UTF8_BOM + lines.join("\n");
        const filename = `balance-sheet-${startDateStr}-${endDateStr}.csv`;

        return new Response(csvContent, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      }
    }

    if (type === "payment-list") {
      const data = await getPaymentList(
        prisma,
        condominiumId,
        startDate,
        endDate,
      );

      if (format === "json") {
        return new Response(
          JSON.stringify(
            data.map((p) => ({
              ...p,
              amount: p.amount.toString(),
              paymentDate:
                p.paymentDate instanceof Date
                  ? p.paymentDate.toISOString()
                  : p.paymentDate,
            })),
          ),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (format === "csv") {
        const header = [
          csvField("Date"),
          csvField("Receipt #"),
          csvField("Unit"),
          csvField("Owner"),
          csvField("Amount (EUR)"),
          csvField("Method"),
          csvField("Reference"),
          csvField("Charge Kind"),
        ].join(CSV_SEP);

        const rows = data.map((p) =>
          [
            csvField(
              formatDate(
                p.paymentDate instanceof Date
                  ? p.paymentDate
                  : new Date(p.paymentDate),
              ),
            ),
            csvField(p.receiptNumber),
            csvField(p.unitIdentifier),
            csvField(p.ownerName),
            csvField(p.amount.toFixed(2)),
            csvField(p.method),
            csvField(p.reference),
            csvField(p.chargeKinds),
          ].join(CSV_SEP),
        );

        const csvContent = UTF8_BOM + [header, ...rows].join("\n");
        const filename = `payment-list-${startDateStr}-${endDateStr}.csv`;

        return new Response(csvContent, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      }

      if (format === "pdf") {
        // Payment list PDF: basic table layout
        return new Response(
          JSON.stringify({
            error: "PDF export for payment-list not yet implemented",
          }),
          { status: 501, headers: { "Content-Type": "application/json" } },
        );
      }
    }

    if (type === "expense-list") {
      const data = await getExpenseList(
        prisma,
        condominiumId,
        startDate,
        endDate,
      );

      if (format === "json") {
        return new Response(
          JSON.stringify(
            data.map((e) => ({
              ...e,
              amount: e.amount.toString(),
              date: e.date instanceof Date ? e.date.toISOString() : e.date,
            })),
          ),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (format === "csv") {
        const header = [
          csvField("Date"),
          csvField("Category"),
          csvField("Supplier"),
          csvField("Description"),
          csvField("Amount (EUR)"),
        ].join(CSV_SEP);

        const rows = data.map((e) =>
          [
            csvField(
              formatDate(e.date instanceof Date ? e.date : new Date(e.date)),
            ),
            csvField(e.category),
            csvField(e.supplier),
            csvField(e.description),
            csvField(e.amount.toFixed(2)),
          ].join(CSV_SEP),
        );

        const csvContent = UTF8_BOM + [header, ...rows].join("\n");
        const filename = `expense-list-${startDateStr}-${endDateStr}.csv`;

        return new Response(csvContent, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      }

      if (format === "pdf") {
        return new Response(
          JSON.stringify({
            error: "PDF export for expense-list not yet implemented",
          }),
          { status: 501, headers: { "Content-Type": "application/json" } },
        );
      }
    }

    if (type === "budget-execution") {
      const fiscalYear = parseInt(fiscalYearStr!, 10);
      const data = await getBudgetExecutionReport(
        prisma,
        condominiumId,
        fiscalYear,
      );

      const fa = (v: { toString(): string }) => formatAmount(v);
      const variance = (p: string, a: string) =>
        formatAmount({ toString: () => (Number(p) - Number(a)).toString() });

      if (format === "json") {
        return new Response(
          JSON.stringify({
            fiscalYear,
            execution: {
              categories: data.execution.categories.map((c) => ({
                id: c.id,
                name: c.name,
                group: c.group,
                isSystem: c.isSystem,
                plannedAmount: c.plannedAmount.toString(),
                actualSpent: c.actualSpent.toString(),
                remaining: c.remaining.toString(),
                percentUsed: c.percentUsed,
              })),
              totals: {
                totalPlanned: data.execution.totals.totalPlanned.toString(),
                totalSpent: data.execution.totals.totalSpent.toString(),
                totalRemaining: data.execution.totals.totalRemaining.toString(),
                overallPercentUsed: data.execution.totals.overallPercentUsed,
              },
            },
            income: {
              ordinary: {
                invoiced: data.income.ordinary.invoiced.toString(),
                collected: data.income.ordinary.collected.toString(),
                outstanding: data.income.ordinary.outstanding.toString(),
              },
              extraordinary: {
                invoiced: data.income.extraordinary.invoiced.toString(),
                collected: data.income.extraordinary.collected.toString(),
                outstanding: data.income.extraordinary.outstanding.toString(),
              },
              reserveFund: {
                invoiced: data.income.reserveFund.invoiced.toString(),
                collected: data.income.reserveFund.collected.toString(),
                outstanding: data.income.reserveFund.outstanding.toString(),
              },
              penalties: {
                charged: data.income.penalties.charged.toString(),
                collected: data.income.penalties.collected.toString(),
              },
              totalCollected: data.income.totalCollected.toString(),
            },
            reserveFund: {
              openingBalance: data.reserveFund.openingBalance.toString(),
              contributionsThisYear:
                data.reserveFund.contributionsThisYear.toString(),
              disbursements: data.reserveFund.disbursements.toString(),
              closingBalance: data.reserveFund.closingBalance.toString(),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (format === "pdf") {
        const condo = await prisma.condominium.findUnique({
          where: { id: condominiumId },
          select: { name: true, address: true, nif: true },
        });

        const inc = data.income;
        const rf = data.reserveFund;
        const ex = data.execution;

        const totalPlanned = fa(ex.totals.totalPlanned);
        const totalActual = fa(ex.totals.totalSpent);
        const totalVarianceVal = ex.totals.totalPlanned.sub(
          ex.totals.totalSpent,
        );
        const totalVarianceStr = formatAmount(totalVarianceVal);
        const netPosition = rf.closingBalance
          .add(inc.totalCollected)
          .sub(ex.totals.totalSpent);

        const pdfProps: BudgetExecutionPDFProps = {
          condominiumName: condo?.name ?? "",
          condominiumAddress: condo?.address ?? "",
          condominiumNif: condo?.nif ?? undefined,
          fiscalYear,
          generatedDate: formatDate(new Date()),
          categoryLines: ex.categories.map((c) => ({
            name: c.name,
            group: c.group,
            isSystem: c.isSystem,
            planned: fa(c.plannedAmount),
            actual: fa(c.actualSpent),
            variance: formatAmount(c.plannedAmount.sub(c.actualSpent)),
            percentUsed: c.percentUsed,
          })),
          totalPlanned,
          totalActual,
          totalVariance: totalVarianceStr,
          incomeLines: [
            {
              source: "Ordinary Quotas",
              invoiced: fa(inc.ordinary.invoiced),
              collected: fa(inc.ordinary.collected),
              outstanding: fa(inc.ordinary.outstanding),
            },
            {
              source: "Extraordinary Fees",
              invoiced: fa(inc.extraordinary.invoiced),
              collected: fa(inc.extraordinary.collected),
              outstanding: fa(inc.extraordinary.outstanding),
            },
            {
              source: "Reserve Fund",
              invoiced: fa(inc.reserveFund.invoiced),
              collected: fa(inc.reserveFund.collected),
              outstanding: fa(inc.reserveFund.outstanding),
            },
            {
              source: "Penalties",
              invoiced: fa(inc.penalties.charged),
              collected: fa(inc.penalties.collected),
              outstanding: "—",
            },
          ],
          totalCollected: fa(inc.totalCollected),
          reserveFundOpening: fa(rf.openingBalance),
          reserveFundContributions: fa(rf.contributionsThisYear),
          reserveFundClosing: fa(rf.closingBalance),
          netPosition: formatAmount(netPosition),
        };

        const element = React.createElement(BudgetExecutionPDF, pdfProps);
        const renderToStream = await loadRenderToStream();
        const stream = await renderToStream(element);

        return new Response(stream as unknown as ReadableStream, {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="budget-execution-${fiscalYear}.pdf"`,
          },
        });
      }

      if (format === "csv") {
        const ex = data.execution;
        const inc = data.income;
        const rf = data.reserveFund;

        const lines: string[] = [
          // Categories section
          [
            csvField("Section"),
            csvField("Category"),
            csvField("Group"),
            csvField("IsSystem"),
            csvField("Planned (EUR)"),
            csvField("Actual (EUR)"),
            csvField("Variance (EUR)"),
            csvField("% Used"),
          ].join(CSV_SEP),
          ...ex.categories.map((c) =>
            [
              csvField("EXPENSES"),
              csvField(c.name),
              csvField(c.group),
              csvField(c.isSystem ? "Y" : "N"),
              csvField(c.plannedAmount.toFixed(2)),
              csvField(c.actualSpent.toFixed(2)),
              csvField(c.plannedAmount.sub(c.actualSpent).toFixed(2)),
              csvField(
                c.isSystem && c.plannedAmount.isZero()
                  ? "—"
                  : `${c.percentUsed.toFixed(1)}%`,
              ),
            ].join(CSV_SEP),
          ),
          [
            csvField("EXPENSES"),
            csvField("TOTAL"),
            csvField(""),
            csvField(""),
            csvField(ex.totals.totalPlanned.toFixed(2)),
            csvField(ex.totals.totalSpent.toFixed(2)),
            csvField(ex.totals.totalRemaining.toFixed(2)),
            csvField(`${ex.totals.overallPercentUsed.toFixed(1)}%`),
          ].join(CSV_SEP),
          "",
          // Income section
          [
            csvField("INCOME"),
            csvField("Ordinary Quotas"),
            csvField(""),
            csvField(""),
            csvField(inc.ordinary.invoiced.toFixed(2)),
            csvField(inc.ordinary.collected.toFixed(2)),
            csvField(inc.ordinary.outstanding.toFixed(2)),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("INCOME"),
            csvField("Extraordinary Fees"),
            csvField(""),
            csvField(""),
            csvField(inc.extraordinary.invoiced.toFixed(2)),
            csvField(inc.extraordinary.collected.toFixed(2)),
            csvField(inc.extraordinary.outstanding.toFixed(2)),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("INCOME"),
            csvField("Reserve Fund"),
            csvField(""),
            csvField(""),
            csvField(inc.reserveFund.invoiced.toFixed(2)),
            csvField(inc.reserveFund.collected.toFixed(2)),
            csvField(inc.reserveFund.outstanding.toFixed(2)),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("INCOME"),
            csvField("Penalties"),
            csvField(""),
            csvField(""),
            csvField(inc.penalties.charged.toFixed(2)),
            csvField(inc.penalties.collected.toFixed(2)),
            csvField(""),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("INCOME"),
            csvField("Total Collected"),
            csvField(""),
            csvField(""),
            csvField(""),
            csvField(inc.totalCollected.toFixed(2)),
            csvField(""),
            csvField(""),
          ].join(CSV_SEP),
          "",
          // Reserve fund section
          [
            csvField("RESERVE FUND"),
            csvField("Opening Balance"),
            csvField(""),
            csvField(""),
            csvField(rf.openingBalance.toFixed(2)),
            csvField(""),
            csvField(""),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("RESERVE FUND"),
            csvField("Contributions This Year"),
            csvField(""),
            csvField(""),
            csvField(rf.contributionsThisYear.toFixed(2)),
            csvField(""),
            csvField(""),
            csvField(""),
          ].join(CSV_SEP),
          [
            csvField("RESERVE FUND"),
            csvField("Closing Balance"),
            csvField(""),
            csvField(""),
            csvField(rf.closingBalance.toFixed(2)),
            csvField(""),
            csvField(""),
            csvField(""),
          ].join(CSV_SEP),
        ];

        return new Response(UTF8_BOM + lines.join("\n"), {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="budget-execution-${fiscalYear}.csv"`,
          },
        });
      }
    }

    // Should not reach here
    return new Response(
      JSON.stringify({ error: "Unhandled combination of type and format" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[reports/balance] Error generating report:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
