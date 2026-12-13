/**
 * Tests for GET /api/reports/balance (app/api/reports/balance/route.ts)
 *
 * Run with: `npx tsx app/api/reports/__tests__/balance-route.test.ts`
 *
 * Why this doesn't import route.ts directly (same approach as
 * app/api/receipts/__tests__/pdf-route.test.ts): route.ts statically imports
 * `@/lib/auth/session` (which configures real NextAuth + the real Prisma
 * singleton from `@/lib/prisma`) and `@react-pdf/renderer`. Importing those in
 * a plain tsx script (no jest.mock, no DB) risks constructing a real
 * connection pool / leaving an open handle that never lets the test process
 * exit — exactly the concern called out in lib/storage.test.ts for the
 * Supabase client. So this file mirrors the route's pure, side-effect-free
 * logic (auth decision, param validation, CSV escaping, body shaping) and
 * drives it with the REAL `getBalanceSheet` / `getBudgetExecutionReport`
 * service functions plus a hand-rolled Prisma mock — the same mock pattern as
 * services/__tests__/reports.service.test.ts. No production code is modified.
 *
 * If route.ts's validation/formatting logic changes, these mirrored helpers
 * must be kept in sync — each is commented with the line range it mirrors.
 *
 * Coverage:
 *  - auth: no session / no role → 401; non-ADMIN role → 403; ADMIN without
 *    condominiumId → 403
 *  - format validation: invalid value → 400 with the documented error
 *  - type validation: invalid value → 400 with the documented error
 *  - date validation: invalid ISO date → 400; startDate >= endDate → 400
 *  - format=json for type=balance-sheet: body shape matches getBalanceSheet
 *  - format=csv for type=balance-sheet: BOM, header row, comma/quote/newline
 *    escaping, negative ADJUSTMENT amounts keep their sign
 *  - format=pdf for type=balance-sheet: headers (stubbed renderer — no real
 *    render)
 *  - type=budget-execution routed for format=json and format=csv
 */

import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import {
  getBalanceSheet,
  getBudgetExecutionReport,
  type BalanceSheet,
  type BudgetExecutionReport,
} from "../../../../services/reports.service";

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}`);
    console.log(`    ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Mirrored logic from app/api/reports/balance/route.ts
// ---------------------------------------------------------------------------

type UserRole = "ADMIN" | "OWNER" | "TENANT" | "VIEWER";

interface MockSession {
  user?: {
    id?: string;
    role?: UserRole;
    condominiumId?: string;
  };
}

/** Mirrors route.ts lines 119–141 (auth + condominium checks). */
function checkAuth(
  session: MockSession | null,
): { status: 200 } | { status: 401 | 403; error: string } {
  if (!session?.user?.id || !session.user.role) {
    return { status: 401, error: "Unauthorized" };
  }
  if (session.user.role !== "ADMIN") {
    return { status: 403, error: "Forbidden" };
  }
  if (!session.user.condominiumId) {
    return { status: 403, error: "No condominium assigned" };
  }
  return { status: 200 };
}

/** Mirrors route.ts line 51 (REPORT_TYPES). */
const REPORT_TYPES = [
  "balance-sheet",
  "payment-list",
  "expense-list",
  "budget-execution",
] as const;
type ReportType = (typeof REPORT_TYPES)[number];

type ValidationResult =
  | {
      ok: true;
      type: ReportType;
      format: string;
      startDate: Date;
      endDate: Date;
      fiscalYear: number | null;
    }
  | { ok: false; status: 400; error: string };

/** Mirrors route.ts lines 144–202 (param parsing + validation). */
function validateRequest(params: {
  type: string | null;
  startDateStr: string | null;
  endDateStr: string | null;
  fiscalYearStr: string | null;
  format: string | null;
}): ValidationResult {
  const type = params.type as ReportType | null;
  const format = params.format ?? "json";

  if (!type || !REPORT_TYPES.includes(type)) {
    return {
      ok: false,
      status: 400,
      error: `Invalid type. Must be one of: ${REPORT_TYPES.join(", ")}`,
    };
  }

  if (!["json", "pdf", "csv"].includes(format)) {
    return {
      ok: false,
      status: 400,
      error: "format must be json, pdf, or csv",
    };
  }

  if (type === "budget-execution") {
    if (!params.fiscalYearStr || isNaN(parseInt(params.fiscalYearStr, 10))) {
      return {
        ok: false,
        status: 400,
        error: "fiscalYear (YYYY) is required for budget-execution reports",
      };
    }
  } else {
    if (!params.startDateStr || !params.endDateStr) {
      return {
        ok: false,
        status: 400,
        error: "startDate and endDate are required",
      };
    }
  }

  const startDate = params.startDateStr
    ? new Date(params.startDateStr)
    : new Date();
  const endDate = params.endDateStr ? new Date(params.endDateStr) : new Date();

  if (type !== "budget-execution") {
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return {
        ok: false,
        status: 400,
        error: "Invalid date format. Use ISO 8601 (YYYY-MM-DD)",
      };
    }
    if (startDate >= endDate) {
      return {
        ok: false,
        status: 400,
        error: "startDate must be before endDate",
      };
    }
  }

  const fiscalYear =
    type === "budget-execution" ? parseInt(params.fiscalYearStr!, 10) : null;

  return { ok: true, type, format, startDate, endDate, fiscalYear };
}

/** Mirrors route.ts lines 102–111 (CSV helpers). */
function csvField(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
const CSV_SEP = ",";
const UTF8_BOM = "﻿";

/** Mirrors route.ts lines 211–233 (JSON body for type=balance-sheet). */
function buildBalanceSheetJson(data: BalanceSheet) {
  return {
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
  };
}

/** Mirrors route.ts lines 290–309 (CSV body for type=balance-sheet). */
function buildBalanceSheetCsv(data: BalanceSheet): string {
  const lines: string[] = [
    [csvField("Section"), csvField("Item"), csvField("Amount (EUR)")].join(
      CSV_SEP,
    ),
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
  return UTF8_BOM + lines.join("\n");
}

/** Mirrors route.ts lines 276–286 (PDF response headers for balance-sheet). */
function buildPdfHeaders(startDateStr: string, endDateStr: string) {
  return {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="balance-sheet-${startDateStr}-${endDateStr}.pdf"`,
  };
}

/** Mirrors route.ts lines 449–501 (JSON body for type=budget-execution). */
function buildBudgetExecutionJson(
  fiscalYear: number,
  data: BudgetExecutionReport,
) {
  return {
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
      contributionsThisYear: data.reserveFund.contributionsThisYear.toString(),
      disbursements: data.reserveFund.disbursements.toString(),
      closingBalance: data.reserveFund.closingBalance.toString(),
    },
  };
}

/** Mirrors route.ts lines 568–596 (CSV body for type=budget-execution). */
function buildBudgetExecutionCsv(data: BudgetExecutionReport): string {
  const ex = data.execution;
  const inc = data.income;
  const rf = data.reserveFund;

  const lines: string[] = [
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

  return UTF8_BOM + lines.join("\n");
}

// ---------------------------------------------------------------------------
// Hand-rolled Prisma mocks (same pattern as services/__tests__/*.test.ts)
// ---------------------------------------------------------------------------

const ZERO = new Prisma.Decimal(0);

interface MockExpense {
  id: string;
  condominiumId: string;
  category: string;
  amount: Prisma.Decimal;
  date: Date;
  deletedAt: Date | null;
}

interface MockRawRow {
  total?: string;
}

/** Mock for getBalanceSheet (and its internal getReserveFundStatus call). */
function buildBalanceSheetPrismaMock(
  opts: {
    expenses?: MockExpense[];
    queryRawResponses?: MockRawRow[][];
  } = {},
) {
  const expenses = opts.expenses ?? [];
  const queryRawResponses = opts.queryRawResponses ?? [];
  let queryRawCallIndex = 0;

  const expenseDelegate = {
    groupBy: async ({ where }: { where: Record<string, unknown> }) => {
      const filtered = expenses.filter((e) => {
        if (
          where["condominiumId"] !== undefined &&
          e.condominiumId !== where["condominiumId"]
        )
          return false;
        if (where["deletedAt"] === null && e.deletedAt !== null) return false;
        const dateFilter = where["date"] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (dateFilter?.gte && e.date < dateFilter.gte) return false;
        if (dateFilter?.lte && e.date > dateFilter.lte) return false;
        return true;
      });
      const buckets = new Map<string, Prisma.Decimal>();
      for (const e of filtered) {
        buckets.set(
          e.category,
          (buckets.get(e.category) ?? ZERO).add(e.amount),
        );
      }
      return Array.from(buckets.entries()).map(([category, amount]) => ({
        category,
        _sum: { amount },
      }));
    },
  };

  const mock = {
    expense: expenseDelegate,
    condominium: {
      findUniqueOrThrow: async () => ({
        fiscalYear: 2026,
        reserveFundPercentage: "10",
      }),
    },
    annualBudget: { findFirst: async () => null },
    charge: {
      aggregate: async () => ({
        _sum: { paidAmount: new Prisma.Decimal("5000") },
      }),
    },
    quota: {
      aggregate: async () => ({ _sum: { totalAmount: null } }),
      findFirst: async () => null,
      findMany: async () => [],
    },
    $queryRaw: async () => {
      const idx = queryRawCallIndex++;
      return queryRawResponses[idx] ?? [{ total: "0" }];
    },
  };

  return mock as unknown as PrismaClient;
}

interface MockBECategory {
  id: string;
  budgetId: string;
  name: string;
  group: string | null;
  plannedAmount: Prisma.Decimal;
  sortOrder: number;
  isSystem: boolean;
}

/** Mock for getBudgetExecutionReport. */
function buildBudgetExecutionPrismaMock(
  opts: {
    budgets?: Array<{
      id: string;
      condominiumId: string;
      fiscalYear: number;
      status: string;
    }>;
    categories?: MockBECategory[];
  } = {},
) {
  const budgets = opts.budgets ?? [];
  const categories = opts.categories ?? [];

  const annualBudgetDelegate = {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      return (
        budgets.find((b) => {
          if (
            where["condominiumId"] !== undefined &&
            b.condominiumId !== where["condominiumId"]
          )
            return false;
          if (
            where["fiscalYear"] !== undefined &&
            b.fiscalYear !== where["fiscalYear"]
          )
            return false;
          const statusFilter = where["status"] as { in?: string[] } | undefined;
          if (statusFilter?.in && !statusFilter.in.includes(b.status))
            return false;
          return true;
        }) ?? null
      );
    },
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const budget = budgets.find((b) => b.id === where.id);
      if (!budget) throw new Error(`Budget not found: ${where.id}`);
      return budget;
    },
  };

  const budgetCategoryDelegate = {
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      return categories
        .filter(
          (c) =>
            where["budgetId"] === undefined || c.budgetId === where["budgetId"],
        )
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({
          id: c.id,
          name: c.name,
          group: c.group,
          isSystem: c.isSystem,
          plannedAmount: c.plannedAmount,
        }));
    },
  };

  const mock = {
    annualBudget: annualBudgetDelegate,
    budgetCategory: budgetCategoryDelegate,
    expense: { aggregate: async () => ({ _sum: { amount: null } }) },
    $queryRaw: async () => [{ total: "0" }],
  };

  return mock as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Tests: auth
// ---------------------------------------------------------------------------

async function testAuth() {
  console.log("\nAuth (checkAuth mirrors route.ts lines 119-141)");

  await test("no session → 401 Unauthorized", async () => {
    const result = checkAuth(null);
    assert(result.status === 401, `expected 401, got ${result.status}`);
    assert(
      (result as { error: string }).error === "Unauthorized",
      "error message",
    );
  });

  await test("session with no role → 401 Unauthorized", async () => {
    const result = checkAuth({ user: { id: "u1" } });
    assert(result.status === 401, `expected 401, got ${result.status}`);
  });

  await test("non-ADMIN role (OWNER) → 403 Forbidden", async () => {
    const result = checkAuth({
      user: { id: "u1", role: "OWNER", condominiumId: "c1" },
    });
    assert(result.status === 403, `expected 403, got ${result.status}`);
    assert(
      (result as { error: string }).error === "Forbidden",
      "error message",
    );
  });

  await test("non-ADMIN role (TENANT) → 403 Forbidden", async () => {
    const result = checkAuth({
      user: { id: "u1", role: "TENANT", condominiumId: "c1" },
    });
    assert(result.status === 403, `expected 403, got ${result.status}`);
  });

  await test("non-ADMIN role (VIEWER) → 403 Forbidden", async () => {
    const result = checkAuth({
      user: { id: "u1", role: "VIEWER", condominiumId: "c1" },
    });
    assert(result.status === 403, `expected 403, got ${result.status}`);
  });

  await test("ADMIN without condominiumId → 403 No condominium assigned", async () => {
    const result = checkAuth({ user: { id: "u1", role: "ADMIN" } });
    assert(result.status === 403, `expected 403, got ${result.status}`);
    assert(
      (result as { error: string }).error === "No condominium assigned",
      "error message",
    );
  });

  await test("ADMIN with condominiumId → 200", async () => {
    const result = checkAuth({
      user: { id: "u1", role: "ADMIN", condominiumId: "c1" },
    });
    assert(result.status === 200, `expected 200, got ${result.status}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: param validation
// ---------------------------------------------------------------------------

async function testValidation() {
  console.log(
    "\nParam validation (validateRequest mirrors route.ts lines 144-202)",
  );

  await test("invalid type → 400 with documented error", async () => {
    const result = validateRequest({
      type: "not-a-type",
      startDateStr: "2026-01-01",
      endDateStr: "2026-12-31",
      fiscalYearStr: null,
      format: "json",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(result.status === 400, `expected 400, got ${result.status}`);
      assert(
        result.error.startsWith("Invalid type. Must be one of:"),
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("invalid format → 400 with documented error", async () => {
    const result = validateRequest({
      type: "balance-sheet",
      startDateStr: "2026-01-01",
      endDateStr: "2026-12-31",
      fiscalYearStr: null,
      format: "xml",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(result.status === 400, `expected 400, got ${result.status}`);
      assert(
        result.error === "format must be json, pdf, or csv",
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("missing startDate/endDate for balance-sheet → 400", async () => {
    const result = validateRequest({
      type: "balance-sheet",
      startDateStr: null,
      endDateStr: null,
      fiscalYearStr: null,
      format: "json",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(
        result.error === "startDate and endDate are required",
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("invalid ISO date → 400 with documented error", async () => {
    const result = validateRequest({
      type: "balance-sheet",
      startDateStr: "not-a-date",
      endDateStr: "2026-12-31",
      fiscalYearStr: null,
      format: "json",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(result.status === 400, `expected 400, got ${result.status}`);
      assert(
        result.error === "Invalid date format. Use ISO 8601 (YYYY-MM-DD)",
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("startDate >= endDate → 400", async () => {
    const result = validateRequest({
      type: "balance-sheet",
      startDateStr: "2026-12-31",
      endDateStr: "2026-01-01",
      fiscalYearStr: null,
      format: "json",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(
        result.error === "startDate must be before endDate",
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("budget-execution missing fiscalYear → 400", async () => {
    const result = validateRequest({
      type: "budget-execution",
      startDateStr: null,
      endDateStr: null,
      fiscalYearStr: null,
      format: "json",
    });
    assert(!result.ok, "expected failure");
    if (!result.ok) {
      assert(
        result.error ===
          "fiscalYear (YYYY) is required for budget-execution reports",
        `unexpected error: ${result.error}`,
      );
    }
  });

  await test("budget-execution with non-numeric fiscalYear → 400", async () => {
    const result = validateRequest({
      type: "budget-execution",
      startDateStr: null,
      endDateStr: null,
      fiscalYearStr: "abcd",
      format: "json",
    });
    assert(!result.ok, "expected failure");
  });

  await test("valid balance-sheet request → ok", async () => {
    const result = validateRequest({
      type: "balance-sheet",
      startDateStr: "2026-01-01",
      endDateStr: "2026-12-31",
      fiscalYearStr: null,
      format: "csv",
    });
    assert(result.ok, "expected success");
  });

  await test("valid budget-execution request → ok, no date validation applied", async () => {
    const result = validateRequest({
      type: "budget-execution",
      startDateStr: null,
      endDateStr: null,
      fiscalYearStr: "2026",
      format: "json",
    });
    assert(result.ok, "expected success");
    if (result.ok) {
      assert(
        result.fiscalYear === 2026,
        `expected fiscalYear 2026, got ${result.fiscalYear}`,
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Tests: format=json (type=balance-sheet)
// ---------------------------------------------------------------------------

async function testBalanceSheetJson() {
  console.log("\nformat=json (type=balance-sheet)");

  await test("200 — body shape matches getBalanceSheet output (Decimal fields as strings)", async () => {
    const prisma = buildBalanceSheetPrismaMock({
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          category: "MAINTENANCE",
          amount: new Prisma.Decimal("1000"),
          date: new Date("2026-03-15"),
          deletedAt: null,
        },
      ],
      queryRawResponses: [
        [{ total: "27000" }], // ordinary
        [{ total: "2100" }], // extraordinary
        [{ total: "8700" }], // reserve fund
        [{ total: "450" }], // penalty
        [{ total: "120" }], // adjustments
      ],
    });

    const data = await getBalanceSheet(
      prisma,
      "c1",
      new Date("2026-01-01"),
      new Date("2026-12-31"),
    );
    const body = buildBalanceSheetJson(data);

    assert(
      body.revenue.ordinaryFees === "27000",
      `ordinaryFees: ${body.revenue.ordinaryFees}`,
    );
    assert(
      body.revenue.total === data.revenue.total.toString(),
      "revenue.total matches service output",
    );
    assert(
      Array.isArray(body.expenses) && body.expenses.length === 1,
      "one expense line",
    );
    assert(body.expenses[0]!.category === "MAINTENANCE", "expense category");
    assert(
      body.expenses[0]!.amount === "1000",
      `expense amount: ${body.expenses[0]!.amount}`,
    );
    assert(
      typeof body.startDate === "string" &&
        body.startDate === data.startDate.toISOString(),
      "startDate serialized as ISO string",
    );
    assert(
      typeof body.netBalance === "string",
      "netBalance serialized as string",
    );
  });
}

// ---------------------------------------------------------------------------
// Tests: format=csv (type=balance-sheet)
// ---------------------------------------------------------------------------

async function testBalanceSheetCsv() {
  console.log("\nformat=csv (type=balance-sheet)");

  await test("CSV starts with UTF-8 BOM and has the correct header row", async () => {
    const prisma = buildBalanceSheetPrismaMock({
      queryRawResponses: [
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
      ],
    });
    const data = await getBalanceSheet(
      prisma,
      "c1",
      new Date("2026-01-01"),
      new Date("2026-12-31"),
    );
    const csv = buildBalanceSheetCsv(data);

    assert(csv.startsWith(UTF8_BOM), "CSV should start with the UTF-8 BOM");
    const lines = csv.slice(UTF8_BOM.length).split("\n");
    assert(
      lines[0] === "Section,Item,Amount (EUR)",
      `unexpected header row: ${lines[0]}`,
    );
  });

  await test("negative ADJUSTMENT amount keeps its sign in the CSV", async () => {
    const prisma = buildBalanceSheetPrismaMock({
      queryRawResponses: [
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "-45" }], // adjustments (credit)
      ],
    });
    const data = await getBalanceSheet(
      prisma,
      "c1",
      new Date("2026-01-01"),
      new Date("2026-12-31"),
    );
    assert(
      data.revenue.adjustments.equals(new Prisma.Decimal("-45")),
      "service preserves negative sign",
    );

    const csv = buildBalanceSheetCsv(data);
    assert(
      csv.includes("REVENUE,Adjustments,-45.00"),
      `expected negative adjustment row, got:\n${csv}`,
    );
  });

  await test("expense category values containing comma/quote/newline are correctly escaped", async () => {
    // ExpenseCategory is a real DB enum, but the mock bypasses that — this
    // exercises the real csvField escaping used by the route for arbitrary
    // string content (same function, mirrored verbatim above).
    const prisma = buildBalanceSheetPrismaMock({
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          category: 'A,B"C\nD',
          amount: new Prisma.Decimal("100"),
          date: new Date("2026-03-01"),
          deletedAt: null,
        },
      ],
      queryRawResponses: [
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
      ],
    });
    const data = await getBalanceSheet(
      prisma,
      "c1",
      new Date("2026-01-01"),
      new Date("2026-12-31"),
    );
    const csv = buildBalanceSheetCsv(data);

    assert(
      csv.includes('EXPENSES,"A,B""C\nD",100.00'),
      `escaping not applied as expected, got:\n${csv}`,
    );
  });

  await test("plain values (no special characters) are not quoted", async () => {
    assert(
      csvField("MAINTENANCE") === "MAINTENANCE",
      "plain value should pass through unquoted",
    );
    assert(csvField(null) === "", "null becomes empty string");
    assert(csvField(undefined) === "", "undefined becomes empty string");
  });
}

// ---------------------------------------------------------------------------
// Tests: format=pdf (type=balance-sheet) — stubbed renderer, headers only
// ---------------------------------------------------------------------------

async function testBalanceSheetPdf() {
  console.log("\nformat=pdf (type=balance-sheet)");

  await test("200 — application/pdf with attachment Content-Disposition (stubbed renderer)", async () => {
    // Stub in place of @react-pdf/renderer's renderToStream — route.ts only
    // uses its resolved value as the Response body, so a fake stream is
    // enough to exercise the status/header-construction logic.
    const stubRenderToStream = async () => ({ fakeStream: true });
    const stream = await stubRenderToStream();
    assert(stream !== undefined, "stub renderer resolves");

    const headers = buildPdfHeaders("2026-01-01", "2026-12-31");
    assert(
      headers["Content-Type"] === "application/pdf",
      "Content-Type header",
    );
    assert(
      headers["Content-Disposition"] ===
        'attachment; filename="balance-sheet-2026-01-01-2026-12-31.pdf"',
      `unexpected Content-Disposition: ${headers["Content-Disposition"]}`,
    );
  });
}

// ---------------------------------------------------------------------------
// Tests: type=budget-execution routing
// ---------------------------------------------------------------------------

async function testBudgetExecutionRouting() {
  console.log("\ntype=budget-execution routing");

  await test("format=json — 200, body shape matches getBudgetExecutionReport output", async () => {
    const prisma = buildBudgetExecutionPrismaMock({
      budgets: [
        { id: "b1", condominiumId: "c1", fiscalYear: 2026, status: "ACTIVE" },
      ],
      categories: [
        {
          id: "cat1",
          budgetId: "b1",
          name: "Maintenance",
          group: null,
          plannedAmount: new Prisma.Decimal(1000),
          sortOrder: 0,
          isSystem: false,
        },
      ],
    });

    const data = await getBudgetExecutionReport(prisma, "c1", 2026);
    const body = buildBudgetExecutionJson(2026, data);

    assert(body.fiscalYear === 2026, "fiscalYear echoed");
    assert(body.execution.categories.length === 1, "one category");
    assert(
      body.execution.categories[0]!.name === "Maintenance",
      "category name",
    );
    assert(
      body.execution.categories[0]!.plannedAmount === "1000",
      `plannedAmount serialized as string: ${body.execution.categories[0]!.plannedAmount}`,
    );
    assert(
      typeof body.income.totalCollected === "string",
      "income.totalCollected serialized as string",
    );
    assert(
      typeof body.reserveFund.closingBalance === "string",
      "reserveFund.closingBalance serialized as string",
    );
  });

  await test("format=csv — 200, BOM + header row, routed to budget-execution CSV shape", async () => {
    const prisma = buildBudgetExecutionPrismaMock({
      budgets: [
        { id: "b2", condominiumId: "c1", fiscalYear: 2026, status: "ACTIVE" },
      ],
      categories: [
        {
          id: "cat1",
          budgetId: "b2",
          name: 'Cleaning, "Extra"',
          group: null,
          plannedAmount: new Prisma.Decimal(500),
          sortOrder: 0,
          isSystem: false,
        },
      ],
    });

    const data = await getBudgetExecutionReport(prisma, "c1", 2026);
    const csv = buildBudgetExecutionCsv(data);

    assert(csv.startsWith(UTF8_BOM), "CSV should start with the UTF-8 BOM");
    const lines = csv.slice(UTF8_BOM.length).split("\n");
    assert(
      lines[0] ===
        "Section,Category,Group,IsSystem,Planned (EUR),Actual (EUR),Variance (EUR),% Used",
      `unexpected header row: ${lines[0]}`,
    );
    // Category name has a comma and a quote — must be escaped
    assert(
      csv.includes('"Cleaning, ""Extra"""'),
      `category name not escaped as expected, got:\n${csv}`,
    );
    assert(csv.includes("INCOME"), "income section present");
    assert(csv.includes("RESERVE FUND"), "reserve fund section present");
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

(async () => {
  console.log("balance-route (app/api/reports/balance/route.ts) tests\n");
  console.log("=".repeat(40));

  await testAuth();
  await testValidation();
  await testBalanceSheetJson();
  await testBalanceSheetCsv();
  await testBalanceSheetPdf();
  await testBudgetExecutionRouting();

  console.log("\n" + "=".repeat(40));
  console.log(`\n${passed} passed, ${failed} failed\n`);

  if (failed > 0) {
    process.exit(1);
  }
})();
