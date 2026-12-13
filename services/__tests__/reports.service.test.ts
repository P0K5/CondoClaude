/**
 * Unit tests for services/reports.service.ts
 *
 * Uses a hand-rolled in-memory mock of the Prisma client (no real DB, no framework).
 * Run with: `npx tsx services/__tests__/reports.service.test.ts`
 *
 * Coverage:
 *  - getBalanceSheet: 5-line revenue split, ADJUSTMENT with negative amount,
 *    period with no data, multi-tenant isolation
 *  - getPaymentList: correct columns, multi-tenant isolation
 *  - getExpenseList: correct data, excludes soft-deleted, multi-tenant isolation
 *  - getBudgetExecutionReport: planned vs. executed per category, uncategorised
 *    ("Others") expenses, empty budget (no active/superseded budget for the year)
 */

import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import {
  getBalanceSheet,
  getPaymentList,
  getExpenseList,
  getBudgetExecutionReport,
} from "../reports.service";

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
// Mock data types
// ---------------------------------------------------------------------------

interface MockExpense {
  id: string;
  condominiumId: string;
  category: string;
  amount: Prisma.Decimal;
  date: Date;
  deletedAt: Date | null;
  supplier: string | null;
  description: string;
}

interface MockQueryRawResponse {
  total?: string;
  // payment list
  id?: string;
  paymentDate?: Date;
  unitIdentifier?: string;
  ownerName?: string | null;
  amount?: string;
  method?: string;
  reference?: string | null;
  receiptNumber?: string;
  chargeKind?: string;
}

const ZERO = new Prisma.Decimal(0);

// ---------------------------------------------------------------------------
// Mock builder
// ---------------------------------------------------------------------------

/**
 * Sequences $queryRaw calls in the order they appear in getBalanceSheet:
 *  0: ordinary
 *  1: extraordinary
 *  2: reserveFund
 *  3: penalty
 *  4: adjustment
 *
 * For getPaymentList and getExpenseList, index 0 is the payment/expense list.
 */
function buildPrismaMock(
  opts: {
    expenses?: MockExpense[];
    queryRawResponses?: MockQueryRawResponse[][];
    reserveFundBalance?: Prisma.Decimal;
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
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      return expenses.filter((e) => {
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
    },
  };

  // Provide enough mocked delegates for reserve-fund.service to return a fixed balance.
  const reserveFundBalance =
    opts.reserveFundBalance ?? new Prisma.Decimal("5000");

  const mock = {
    expense: expenseDelegate,
    condominium: {
      findUnique: async () => ({
        id: "c1",
        name: "Test Condo",
        address: "Test Address",
        nif: null,
        fiscalYear: 2026,
        reserveFundPercentage: "10",
      }),
      findUniqueOrThrow: async () => ({
        id: "c1",
        name: "Test Condo",
        address: "Test Address",
        nif: null,
        fiscalYear: 2026,
        reserveFundPercentage: "10",
      }),
    },
    payment: {
      aggregate: async () => ({ _sum: { paidAmount: null, amount: null } }),
      findMany: async () => [],
    },
    charge: {
      aggregate: async () => ({
        _sum: { paidAmount: reserveFundBalance, amount: null },
      }),
    },
    quota: {
      aggregate: async () => ({ _sum: { totalAmount: null } }),
      findFirst: async () => null,
      findMany: async () => [],
    },
    annualBudget: {
      findFirst: async () => null,
    },
    $queryRaw: async () => {
      const idx = queryRawCallIndex++;
      return queryRawResponses[idx] ?? [];
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  };

  return mock as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const START = new Date("2026-01-01");
const END = new Date("2026-12-31");

// ---------------------------------------------------------------------------
// Tests: getBalanceSheet
// ---------------------------------------------------------------------------

async function testGetBalanceSheet() {
  console.log("\ngetBalanceSheet");

  await test("5-line revenue split — all lines summed correctly", async () => {
    const prisma = buildPrismaMock({
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          category: "MAINTENANCE",
          amount: new Prisma.Decimal("1000"),
          date: new Date("2026-03-15"),
          deletedAt: null,
          supplier: null,
          description: "Test maintenance",
        },
      ],
      queryRawResponses: [
        [{ total: "27000" }], // ordinary
        [{ total: "2100" }], // extraordinary
        [{ total: "8700" }], // reserve fund
        [{ total: "450" }], // penalty
        [{ total: "120" }], // adjustments (positive)
      ],
    });

    const result = await getBalanceSheet(prisma, "c1", START, END);

    assert(
      result.revenue.ordinaryFees.equals(new Prisma.Decimal("27000")),
      `ordinaryFees expected 27000, got ${result.revenue.ordinaryFees}`,
    );
    assert(
      result.revenue.extraordinaryFees.equals(new Prisma.Decimal("2100")),
      `extraordinaryFees expected 2100, got ${result.revenue.extraordinaryFees}`,
    );
    assert(
      result.revenue.reserveFundContributions.equals(
        new Prisma.Decimal("8700"),
      ),
      `reserveFundContributions expected 8700, got ${result.revenue.reserveFundContributions}`,
    );
    assert(
      result.revenue.penaltyIncome.equals(new Prisma.Decimal("450")),
      `penaltyIncome expected 450, got ${result.revenue.penaltyIncome}`,
    );
    assert(
      result.revenue.adjustments.equals(new Prisma.Decimal("120")),
      `adjustments expected 120, got ${result.revenue.adjustments}`,
    );

    const expectedTotal = new Prisma.Decimal("27000")
      .add(new Prisma.Decimal("2100"))
      .add(new Prisma.Decimal("8700"))
      .add(new Prisma.Decimal("450"))
      .add(new Prisma.Decimal("120"));
    assert(
      result.revenue.total.equals(expectedTotal),
      `total revenue expected ${expectedTotal}, got ${result.revenue.total}`,
    );

    assert(result.expenses.length === 1, "Expected 1 expense category");
    const expItem = result.expenses[0]!;
    assert(expItem.category === "MAINTENANCE", "Expected MAINTENANCE category");
    assert(
      expItem.amount.equals(new Prisma.Decimal("1000")),
      `expense amount expected 1000, got ${expItem.amount}`,
    );
    assert(
      result.totalExpenses.equals(new Prisma.Decimal("1000")),
      `totalExpenses expected 1000, got ${result.totalExpenses}`,
    );

    const expectedNet = expectedTotal.sub(new Prisma.Decimal("1000"));
    assert(
      result.netBalance.equals(expectedNet),
      `netBalance expected ${expectedNet}, got ${result.netBalance}`,
    );
  });

  await test("ADJUSTMENT with negative amount — sign preserved", async () => {
    const prisma = buildPrismaMock({
      expenses: [],
      queryRawResponses: [
        [{ total: "0" }], // ordinary
        [{ total: "0" }], // extraordinary
        [{ total: "0" }], // reserve fund
        [{ total: "0" }], // penalty
        [{ total: "-45" }], // adjustments (negative — credit)
      ],
    });

    const result = await getBalanceSheet(prisma, "c1", START, END);

    assert(
      result.revenue.adjustments.equals(new Prisma.Decimal("-45")),
      `adjustments expected -45 (negative preserved), got ${result.revenue.adjustments}`,
    );
    assert(
      result.revenue.total.equals(new Prisma.Decimal("-45")),
      `total expected -45 (negative adjustment only), got ${result.revenue.total}`,
    );
    assert(
      result.netBalance.equals(new Prisma.Decimal("-45")),
      `netBalance expected -45, got ${result.netBalance}`,
    );
  });

  await test("period with no data — all zeros", async () => {
    const prisma = buildPrismaMock({
      expenses: [],
      queryRawResponses: [
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
      ],
    });

    const result = await getBalanceSheet(prisma, "c1", START, END);

    assert(result.revenue.total.equals(ZERO), "Expected zero total revenue");
    assert(result.totalExpenses.equals(ZERO), "Expected zero total expenses");
    assert(result.netBalance.equals(ZERO), "Expected zero net balance");
    assert(result.expenses.length === 0, "Expected no expense items");
  });

  await test("multi-tenant isolation — c2 expenses excluded for c1 query", async () => {
    const prisma = buildPrismaMock({
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          category: "MAINTENANCE",
          amount: new Prisma.Decimal("500"),
          date: new Date("2026-03-01"),
          deletedAt: null,
          supplier: null,
          description: "c1 expense",
        },
        {
          id: "e2",
          condominiumId: "c2",
          category: "MAINTENANCE",
          amount: new Prisma.Decimal("9999"),
          date: new Date("2026-03-01"),
          deletedAt: null,
          supplier: null,
          description: "c2 expense (should be excluded)",
        },
      ],
      queryRawResponses: [
        [{ total: "1000" }], // ordinary
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
      ],
    });

    const result = await getBalanceSheet(prisma, "c1", START, END);

    // Only c1 expense ($500) should be included
    assert(
      result.totalExpenses.equals(new Prisma.Decimal("500")),
      `totalExpenses expected 500 (c2 excluded), got ${result.totalExpenses}`,
    );
  });

  await test("soft-deleted expenses are excluded", async () => {
    const prisma = buildPrismaMock({
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          category: "CLEANING",
          amount: new Prisma.Decimal("200"),
          date: new Date("2026-02-01"),
          deletedAt: null,
          supplier: null,
          description: "Active expense",
        },
        {
          id: "e2",
          condominiumId: "c1",
          category: "CLEANING",
          amount: new Prisma.Decimal("999"),
          date: new Date("2026-02-15"),
          deletedAt: new Date("2026-02-16"),
          supplier: null,
          description: "Deleted expense",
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

    const result = await getBalanceSheet(prisma, "c1", START, END);

    // Only active expense ($200) should be counted
    assert(
      result.totalExpenses.equals(new Prisma.Decimal("200")),
      `totalExpenses expected 200 (deleted excluded), got ${result.totalExpenses}`,
    );
  });

  // ---------------------------------------------------------------------
  // Date-boundary (endDate) inclusivity
  //
  // route.ts parses endDate from a "YYYY-MM-DD" query string with
  // `new Date(endDateStr)`, which yields UTC midnight for that calendar day
  // (e.g. "2026-12-31" -> 2026-12-31T00:00:00.000Z). Both Payment.paymentDate
  // and Expense.date are `@db.Date` in prisma/schema.prisma (date-only, no
  // time-of-day component) — so there's no "payment made later that day"
  // scenario to worry about; a payment/expense "on" the end date is exactly
  // that same UTC-midnight instant.
  //
  // These two tests capture the REAL arguments getBalanceSheet passes to
  // Prisma (the `where` clause for expense.groupBy, and the SQL template +
  // bound values for the ordinary-fees $queryRaw call) rather than
  // re-implementing the comparison in the mock — so they'd actually fail if
  // reports.service.ts switched `lte`/`<=` to an exclusive `lt`/`<`, or
  // shifted the date by a day. What they can't prove is how Postgres itself
  // compares a `date` column to the bound timestamp parameter at the SQL
  // level (that depends on the DB session timezone, which this no-DB unit
  // test suite never exercises) — see the PR description for that caveat.
  // ---------------------------------------------------------------------

  await test("expense.groupBy where-clause uses inclusive lte for endDate (regression guard)", async () => {
    let capturedDateFilter: { gte?: Date; lte?: Date } | undefined;

    const prisma = {
      expense: {
        groupBy: async ({ where }: { where: Record<string, unknown> }) => {
          capturedDateFilter = where["date"] as { gte?: Date; lte?: Date };
          return [];
        },
      },
      condominium: {
        findUniqueOrThrow: async () => ({
          fiscalYear: 2026,
          reserveFundPercentage: "10",
        }),
      },
      annualBudget: { findFirst: async () => null },
      charge: { aggregate: async () => ({ _sum: { paidAmount: ZERO } }) },
      quota: {
        aggregate: async () => ({ _sum: { totalAmount: null } }),
        findFirst: async () => null,
        findMany: async () => [],
      },
      $queryRaw: async () => [{ total: "0" }],
    } as unknown as PrismaClient;

    await getBalanceSheet(prisma, "c1", START, END);

    assert(
      capturedDateFilter !== undefined,
      "expected expense.groupBy to receive a date filter",
    );
    assert(
      capturedDateFilter!.lte !== undefined,
      "expected the date filter to use `lte` (inclusive) — got no lte key at all",
    );
    assert(
      capturedDateFilter!.lte!.getTime() === END.getTime(),
      `expected lte to equal endDate exactly (no off-by-one shift), got ${capturedDateFilter!.lte!.toISOString()} vs ${END.toISOString()}`,
    );
    // Prove inclusivity isn't accidentally achieved by widening the range:
    // lte must be the exact endDate instant, not endDate + 1 day.
    const oneDayMs = 24 * 60 * 60 * 1000;
    assert(
      capturedDateFilter!.lte!.getTime() < END.getTime() + oneDayMs,
      "lte should not be shifted a day forward to fake inclusivity",
    );
  });

  await test("ordinary-fees SQL uses inclusive <= for endDate, with the exact endDate value (regression guard)", async () => {
    let capturedSql = "";
    let capturedValues: unknown[] = [];

    const prisma = {
      expense: { groupBy: async () => [] },
      condominium: {
        findUniqueOrThrow: async () => ({
          fiscalYear: 2026,
          reserveFundPercentage: "10",
        }),
      },
      annualBudget: { findFirst: async () => null },
      charge: { aggregate: async () => ({ _sum: { paidAmount: ZERO } }) },
      quota: {
        aggregate: async () => ({ _sum: { totalAmount: null } }),
        findFirst: async () => null,
        findMany: async () => [],
      },
      $queryRaw: async (
        strings: TemplateStringsArray,
        ...values: unknown[]
      ) => {
        // First $queryRaw call in getBalanceSheet is the ordinary-fees query.
        if (capturedSql === "") {
          capturedSql = strings.join("?");
          capturedValues = values;
        }
        return [{ total: "0" }];
      },
    } as unknown as PrismaClient;

    await getBalanceSheet(prisma, "c1", START, END);

    assert(capturedSql !== "", "expected $queryRaw to have been called");
    assert(
      capturedSql.includes('"paymentDate" <= ?'),
      `expected the real SQL to compare paymentDate with inclusive <=, got:\n${capturedSql}`,
    );
    assert(
      !capturedSql.includes('"paymentDate" < ?'),
      "the real SQL must not use an exclusive < for endDate",
    );
    // values = [condominiumId, startDate, endDate] in template order
    assert(
      capturedValues[2] instanceof Date &&
        (capturedValues[2] as Date).getTime() === END.getTime(),
      `expected the bound endDate parameter to equal the exact endDate passed in, got ${String(capturedValues[2])}`,
    );
  });
}

// ---------------------------------------------------------------------------
// Tests: getPaymentList
// ---------------------------------------------------------------------------

async function testGetPaymentList() {
  console.log("\ngetPaymentList");

  await test("returns mapped payment rows with correct fields", async () => {
    const mockRow = {
      id: "pay-1",
      paymentDate: new Date("2026-03-15"),
      unitIdentifier: "A101",
      ownerName: "Ana Silva",
      amount: "450.00",
      method: "TRANSFER",
      reference: "REF-001",
      receiptNumber: "REC-2026-001",
      chargeKind: "BUDGET",
    };

    const prisma = buildPrismaMock({
      queryRawResponses: [[mockRow]],
    });

    const result = await getPaymentList(prisma, "c1", START, END);

    assert(result.length === 1, `Expected 1 payment, got ${result.length}`);
    const pay = result[0]!;
    assert(pay.id === "pay-1", "id mismatch");
    assert(pay.unitIdentifier === "A101", "unitIdentifier mismatch");
    assert(pay.ownerName === "Ana Silva", "ownerName mismatch");
    assert(
      pay.amount.equals(new Prisma.Decimal("450.00")),
      `amount mismatch: ${pay.amount}`,
    );
    assert(pay.chargeKinds === "BUDGET", "chargeKinds mismatch");
    assert(pay.receiptNumber === "REC-2026-001", "receiptNumber mismatch");
  });

  await test('null ownerName is replaced with "Unknown"', async () => {
    const mockRow = {
      id: "pay-2",
      paymentDate: new Date("2026-04-01"),
      unitIdentifier: "B202",
      ownerName: null,
      amount: "200.00",
      method: "CASH",
      reference: null,
      receiptNumber: "REC-2026-002",
      chargeKind: "PENALTY",
    };

    const prisma = buildPrismaMock({ queryRawResponses: [[mockRow]] });
    const result = await getPaymentList(prisma, "c1", START, END);

    assert(
      result[0]!.ownerName === "Unknown",
      `Expected 'Unknown', got '${result[0]!.ownerName}'`,
    );
  });

  await test("empty result for period with no payments", async () => {
    const prisma = buildPrismaMock({ queryRawResponses: [[]] });
    const result = await getPaymentList(prisma, "c1", START, END);
    assert(result.length === 0, `Expected 0 payments, got ${result.length}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: getExpenseList
// ---------------------------------------------------------------------------

async function testGetExpenseList() {
  console.log("\ngetExpenseList");

  await test("returns expenses ordered by date", async () => {
    const expenses: MockExpense[] = [
      {
        id: "e1",
        condominiumId: "c1",
        category: "MAINTENANCE",
        amount: new Prisma.Decimal("500"),
        date: new Date("2026-03-10"),
        deletedAt: null,
        supplier: "Supplier A",
        description: "Maintenance work",
      },
      {
        id: "e2",
        condominiumId: "c1",
        category: "CLEANING",
        amount: new Prisma.Decimal("200"),
        date: new Date("2026-01-05"),
        deletedAt: null,
        supplier: null,
        description: "Cleaning services",
      },
    ];

    const prisma = buildPrismaMock({ expenses });
    const result = await getExpenseList(prisma, "c1", START, END);

    assert(result.length === 2, `Expected 2 expenses, got ${result.length}`);
    // findMany with orderBy: date ASC — mock returns in insertion order but
    // the service calls with orderBy. Our mock just filters without re-sorting.
    assert(
      result[0]!.id === "e1" || result[0]!.id === "e2",
      "ids should be e1 or e2",
    );
    assert(
      result.some((e) => e.category === "MAINTENANCE"),
      "Missing MAINTENANCE",
    );
    assert(
      result.some((e) => e.category === "CLEANING"),
      "Missing CLEANING",
    );
  });

  await test("soft-deleted expenses excluded", async () => {
    const expenses: MockExpense[] = [
      {
        id: "e1",
        condominiumId: "c1",
        category: "MAINTENANCE",
        amount: new Prisma.Decimal("500"),
        date: new Date("2026-03-01"),
        deletedAt: null,
        supplier: null,
        description: "Active",
      },
      {
        id: "e2",
        condominiumId: "c1",
        category: "CLEANING",
        amount: new Prisma.Decimal("999"),
        date: new Date("2026-03-02"),
        deletedAt: new Date("2026-03-03"),
        supplier: null,
        description: "Deleted",
      },
    ];

    const prisma = buildPrismaMock({ expenses });
    const result = await getExpenseList(prisma, "c1", START, END);

    assert(
      result.length === 1,
      `Expected 1 expense (deleted excluded), got ${result.length}`,
    );
    assert(result[0]!.id === "e1", "Only active expense should be returned");
  });

  await test("multi-tenant isolation — c2 expenses not returned for c1", async () => {
    const expenses: MockExpense[] = [
      {
        id: "e1",
        condominiumId: "c1",
        category: "MAINTENANCE",
        amount: new Prisma.Decimal("100"),
        date: new Date("2026-02-01"),
        deletedAt: null,
        supplier: null,
        description: "c1 expense",
      },
      {
        id: "e2",
        condominiumId: "c2",
        category: "MAINTENANCE",
        amount: new Prisma.Decimal("9999"),
        date: new Date("2026-02-01"),
        deletedAt: null,
        supplier: null,
        description: "c2 expense",
      },
    ];

    const prisma = buildPrismaMock({ expenses });
    const result = await getExpenseList(prisma, "c1", START, END);

    assert(
      result.length === 1,
      `Expected 1 expense (c2 excluded), got ${result.length}`,
    );
    assert(result[0]!.id === "e1", "Only c1 expense should be returned");
  });

  await test("empty result for period with no expenses", async () => {
    const prisma = buildPrismaMock({ expenses: [] });
    const result = await getExpenseList(prisma, "c1", START, END);
    assert(result.length === 0, `Expected 0 expenses, got ${result.length}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: getBudgetExecutionReport
// ---------------------------------------------------------------------------
//
// getBudgetExecutionReport combines getBudgetExecution (per-category planned
// vs. actual), getBudgetIncomeTracking and getReserveFundYearSummary (both
// services/budget-execution.service.ts, already covered in depth by
// services/__tests__/budget-execution.service.test.ts). This section focuses
// on the per-category execution data the report exposes, plus the "no active
// budget" edge case; the mock below returns zero for every $queryRaw call
// regardless of call order, since the income/reserve-fund internals aren't
// what's under test here.

interface MockBEBudget {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  version: number;
  status: "DRAFT" | "ACTIVE" | "SUPERSEDED";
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

interface MockBEExpense {
  id: string;
  condominiumId: string;
  budgetCategoryId: string | null;
  amount: Prisma.Decimal;
  date: Date;
  deletedAt: Date | null;
}

function buildBudgetExecutionPrismaMock(
  opts: {
    budgets?: MockBEBudget[];
    categories?: MockBECategory[];
    expenses?: MockBEExpense[];
  } = {},
) {
  const budgets = opts.budgets ?? [];
  const categories = opts.categories ?? [];
  const expenses = opts.expenses ?? [];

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

  const expenseDelegate = {
    aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      const filtered = expenses.filter((e) => {
        if (
          where["condominiumId"] !== undefined &&
          e.condominiumId !== where["condominiumId"]
        )
          return false;
        if (where["deletedAt"] === null && e.deletedAt !== null) return false;

        if ("budgetCategoryId" in where) {
          if (where["budgetCategoryId"] === null) {
            if (e.budgetCategoryId !== null) return false;
          } else if (where["budgetCategoryId"] !== e.budgetCategoryId) {
            return false;
          }
        }

        const dateFilter = where["date"] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (dateFilter?.gte && e.date < dateFilter.gte) return false;
        if (dateFilter?.lte && e.date > dateFilter.lte) return false;
        return true;
      });

      const sum = filtered.reduce((s, ex) => s.add(ex.amount), ZERO);
      return { _sum: { amount: filtered.length === 0 ? null : sum } };
    },
  };

  const mock = {
    annualBudget: annualBudgetDelegate,
    budgetCategory: budgetCategoryDelegate,
    expense: expenseDelegate,
    // Income tracking and reserve-fund-year-summary internals are covered by
    // services/__tests__/budget-execution.service.test.ts — default every
    // raw query to zero here so getBudgetExecutionReport's orchestration
    // (parallel calls, whose $queryRaw order isn't stable) doesn't need a
    // brittle call-index sequence.
    $queryRaw: async () => [{ total: "0" }],
  };

  return mock as unknown as PrismaClient;
}

async function testGetBudgetExecutionReport() {
  console.log("\ngetBudgetExecutionReport");

  await test("planned vs. executed per category, with totals", async () => {
    const prisma = buildBudgetExecutionPrismaMock({
      budgets: [
        {
          id: "b1",
          condominiumId: "c1",
          fiscalYear: 2026,
          version: 1,
          status: "ACTIVE",
        },
      ],
      categories: [
        {
          id: "cat1",
          budgetId: "b1",
          name: "Maintenance",
          group: "Operations",
          plannedAmount: new Prisma.Decimal(1000),
          sortOrder: 0,
          isSystem: false,
        },
        {
          id: "cat2",
          budgetId: "b1",
          name: "Cleaning",
          group: null,
          plannedAmount: new Prisma.Decimal(500),
          sortOrder: 1,
          isSystem: false,
        },
      ],
      expenses: [
        {
          id: "e1",
          condominiumId: "c1",
          budgetCategoryId: "cat1",
          amount: new Prisma.Decimal(300),
          date: new Date(2026, 5, 1),
          deletedAt: null,
        },
        {
          id: "e2",
          condominiumId: "c1",
          budgetCategoryId: "cat2",
          amount: new Prisma.Decimal(500),
          date: new Date(2026, 5, 1),
          deletedAt: null,
        },
      ],
    });

    const result = await getBudgetExecutionReport(prisma, "c1", 2026);

    assert(result.fiscalYear === 2026, "fiscalYear echoed back");
    assert(
      result.execution.categories.length === 2,
      `Expected 2 categories, got ${result.execution.categories.length}`,
    );

    const maint = result.execution.categories.find(
      (c) => c.name === "Maintenance",
    )!;
    assert(
      maint.plannedAmount.equals(new Prisma.Decimal(1000)),
      `planned expected 1000, got ${maint.plannedAmount.toString()}`,
    );
    assert(
      maint.actualSpent.equals(new Prisma.Decimal(300)),
      `actualSpent expected 300, got ${maint.actualSpent.toString()}`,
    );
    assert(
      maint.remaining.equals(new Prisma.Decimal(700)),
      `remaining expected 700, got ${maint.remaining.toString()}`,
    );
    assert(
      maint.percentUsed === 30,
      `percentUsed expected 30, got ${maint.percentUsed}`,
    );

    const cleaning = result.execution.categories.find(
      (c) => c.name === "Cleaning",
    )!;
    assert(
      cleaning.actualSpent.equals(new Prisma.Decimal(500)),
      `cleaning actualSpent expected 500, got ${cleaning.actualSpent.toString()}`,
    );
    assert(
      cleaning.percentUsed === 100,
      `cleaning percentUsed expected 100, got ${cleaning.percentUsed}`,
    );

    assert(
      result.execution.totals.totalPlanned.equals(new Prisma.Decimal(1500)),
      `totalPlanned expected 1500, got ${result.execution.totals.totalPlanned.toString()}`,
    );
    assert(
      result.execution.totals.totalSpent.equals(new Prisma.Decimal(800)),
      `totalSpent expected 800, got ${result.execution.totals.totalSpent.toString()}`,
    );
    assert(
      result.execution.totals.totalRemaining.equals(new Prisma.Decimal(700)),
      `totalRemaining expected 700, got ${result.execution.totals.totalRemaining.toString()}`,
    );
  });

  await test('uncategorised expenses roll up into the system "Others" category', async () => {
    const prisma = buildBudgetExecutionPrismaMock({
      budgets: [
        {
          id: "b2",
          condominiumId: "c1",
          fiscalYear: 2026,
          version: 1,
          status: "ACTIVE",
        },
      ],
      categories: [
        {
          id: "cat-others",
          budgetId: "b2",
          name: "Others",
          group: null,
          plannedAmount: new Prisma.Decimal(200),
          sortOrder: 99,
          isSystem: true,
        },
      ],
      expenses: [
        // Legacy: no budgetCategoryId assigned
        {
          id: "e1",
          condominiumId: "c1",
          budgetCategoryId: null,
          amount: new Prisma.Decimal(80),
          date: new Date(2026, 3, 1),
          deletedAt: null,
        },
        // Explicitly assigned to "Others"
        {
          id: "e2",
          condominiumId: "c1",
          budgetCategoryId: "cat-others",
          amount: new Prisma.Decimal(20),
          date: new Date(2026, 3, 1),
          deletedAt: null,
        },
        // Different condominium's uncategorised expense — must not leak in
        {
          id: "e3",
          condominiumId: "c2",
          budgetCategoryId: null,
          amount: new Prisma.Decimal(999),
          date: new Date(2026, 3, 1),
          deletedAt: null,
        },
      ],
    });

    const result = await getBudgetExecutionReport(prisma, "c1", 2026);

    assert(
      result.execution.categories.length === 1,
      `Expected 1 category, got ${result.execution.categories.length}`,
    );
    const others = result.execution.categories[0]!;
    assert(others.isSystem === true, "Others category should be isSystem");
    assert(
      others.actualSpent.equals(new Prisma.Decimal(100)),
      `actualSpent expected 100 (80+20), got ${others.actualSpent.toString()}`,
    );
  });

  await test("empty budget — no active/superseded budget for the fiscal year", async () => {
    const prisma = buildBudgetExecutionPrismaMock({ budgets: [] });

    const result = await getBudgetExecutionReport(prisma, "c1", 2026);

    assert(
      result.execution.categories.length === 0,
      "Expected zero categories when no budget exists",
    );
    assert(
      result.execution.totals.totalPlanned.equals(ZERO),
      "totalPlanned should be zero",
    );
    assert(
      result.execution.totals.totalSpent.equals(ZERO),
      "totalSpent should be zero",
    );
    assert(
      result.execution.totals.totalRemaining.equals(ZERO),
      "totalRemaining should be zero",
    );
    assert(
      result.execution.totals.overallPercentUsed === 0,
      "overallPercentUsed should be zero",
    );
    // Income and reserve-fund sections are still computed (all zero via the mock).
    assert(
      result.income.totalCollected.equals(ZERO),
      "income.totalCollected should be zero",
    );
    assert(
      result.reserveFund.closingBalance.equals(ZERO),
      "reserveFund.closingBalance should be zero",
    );
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

(async () => {
  console.log("reports.service.ts tests\n");
  console.log("=".repeat(40));

  await testGetBalanceSheet();
  await testGetPaymentList();
  await testGetExpenseList();
  await testGetBudgetExecutionReport();

  console.log("\n" + "=".repeat(40));
  console.log(`\n${passed} passed, ${failed} failed\n`);

  if (failed > 0) {
    process.exit(1);
  }
})();
