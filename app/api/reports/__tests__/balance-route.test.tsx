/**
 * @jest-environment node
 */

/**
 * Tests for GET /api/reports/balance (app/api/reports/balance/route.ts)
 *
 * Drives the REAL route handler (not a copy of its logic). `@/lib/auth`,
 * `@/lib/auth/session` and `@react-pdf/renderer` are already stubbed globally
 * in jest.setup.ts; this file additionally mocks `@/lib/prisma` with a
 * hand-rolled delegate object (same shape as services/__tests__/reports.service.test.ts's
 * mock) so no real DB is touched. The `/** @jest-environment node *\/` docblock
 * above makes `Request`/`Response`/`Headers` the real Node globals (the
 * default jsdom environment doesn't give the route's `new URL(request.url)`
 * and `Response` usage a faithful environment).
 *
 * Run with: `npx jest --runInBand --testMatch "**\/balance-route.test.tsx"`
 *
 * Coverage:
 *  - auth: no session / no role → 401; non-ADMIN role → 403; ADMIN without
 *    condominiumId → 403
 *  - format validation: invalid value → 400 with the documented error
 *  - type validation: invalid value → 400 with the documented error
 *  - date validation: invalid ISO date → 400; startDate >= endDate → 400
 *  - format=json (type=balance-sheet): body shape matches getBalanceSheet
 *  - format=csv (type=balance-sheet): BOM, header row, comma/quote/newline
 *    escaping, negative ADJUSTMENT amounts keep their sign
 *  - format=pdf (type=balance-sheet): application/pdf + attachment headers
 *  - type=budget-execution routed for format=json and format=csv
 */

import { Prisma } from "@prisma/client";
import { getServerSession } from "@/lib/auth/session";
import { renderToStream } from "@react-pdf/renderer";

// ---------------------------------------------------------------------------
// @/lib/prisma mock.
//
// The factory below must be fully self-contained (no reference to an outer
// variable): SWC/Babel's CJS interop hoists EVERY `import` statement in this
// file — including `import { GET } from "../balance/route"` further down,
// and `import { prisma } from "@/lib/prisma"` right after it — above any
// plain `const`, even one written earlier in the file (only `jest.mock()`
// calls get hoisted above those imports). A `const mockPrismaDelegates = {...}`
// referenced from inside the factory would still hit its temporal dead zone.
// So the mock object lives inline here; `prisma` is imported normally below
// (resolving to this mock) and cast to a typed handle for configuring
// `jest.fn()`s per test.
// ---------------------------------------------------------------------------

jest.mock("@/lib/prisma", () => ({
  prisma: {
    expense: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
      aggregate: jest.fn(),
    },
    condominium: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    annualBudget: {
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    budgetCategory: {
      findMany: jest.fn(),
    },
    charge: {
      aggregate: jest.fn(),
    },
    quota: {
      aggregate: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    payment: {
      aggregate: jest.fn(),
      findMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));

// Import the real route AFTER the mock above is registered, and the mocked
// `prisma` itself so tests can configure its jest.fn() delegates.
import { GET } from "../balance/route";
import { prisma } from "@/lib/prisma";

interface MockPrismaHandle {
  expense: { groupBy: jest.Mock; findMany: jest.Mock; aggregate: jest.Mock };
  condominium: { findUnique: jest.Mock; findUniqueOrThrow: jest.Mock };
  annualBudget: { findFirst: jest.Mock; findUniqueOrThrow: jest.Mock };
  budgetCategory: { findMany: jest.Mock };
  charge: { aggregate: jest.Mock };
  quota: { aggregate: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock };
  payment: { aggregate: jest.Mock; findMany: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
}

const mockPrismaDelegates = prisma as unknown as MockPrismaHandle;

const mockGetServerSession = getServerSession as jest.Mock;
const mockRenderToStream = renderToStream as jest.Mock;

// ---------------------------------------------------------------------------
// Session fixtures
// ---------------------------------------------------------------------------

const ADMIN_SESSION = {
  user: { id: "user-admin-1", role: "ADMIN", condominiumId: "c1" },
};

function url(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams(
    Object.entries(params).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  return `http://test/api/reports/balance?${qs.toString()}`;
}

// ---------------------------------------------------------------------------
// Prisma mock setup helpers
// ---------------------------------------------------------------------------

const ZERO = new Prisma.Decimal(0);

/**
 * Configures the shared prisma mock for getBalanceSheet (+ its internal
 * getReserveFundStatus call). Mirrors the mock in
 * services/__tests__/reports.service.test.ts.
 */
function setupBalanceSheetPrisma(
  opts: {
    expenseGroups?: Array<{ category: string; amount: Prisma.Decimal }>;
    queryRawResponses?: Array<Array<{ total: string }>>;
  } = {},
) {
  const expenseGroups = opts.expenseGroups ?? [];
  const queryRawResponses = opts.queryRawResponses ?? [
    [{ total: "0" }],
    [{ total: "0" }],
    [{ total: "0" }],
    [{ total: "0" }],
    [{ total: "0" }],
  ];

  mockPrismaDelegates.expense.groupBy.mockResolvedValue(
    expenseGroups.map((g) => ({
      category: g.category,
      _sum: { amount: g.amount },
    })),
  );
  mockPrismaDelegates.condominium.findUniqueOrThrow.mockResolvedValue({
    fiscalYear: 2026,
    reserveFundPercentage: "10",
  });
  mockPrismaDelegates.condominium.findUnique.mockResolvedValue({
    name: "Edificio Teste",
    address: "Rua de Teste, 1",
    nif: null,
  });
  mockPrismaDelegates.annualBudget.findFirst.mockResolvedValue(null);
  mockPrismaDelegates.charge.aggregate.mockResolvedValue({
    _sum: { paidAmount: ZERO },
  });
  mockPrismaDelegates.quota.aggregate.mockResolvedValue({
    _sum: { totalAmount: null },
  });
  mockPrismaDelegates.quota.findFirst.mockResolvedValue(null);
  mockPrismaDelegates.quota.findMany.mockResolvedValue([]);

  let callIndex = 0;
  mockPrismaDelegates.$queryRaw.mockImplementation(async () => {
    const idx = callIndex++;
    return queryRawResponses[idx] ?? [{ total: "0" }];
  });
}

/** Configures the shared prisma mock for getBudgetExecutionReport. */
function setupBudgetExecutionPrisma(
  opts: {
    budgets?: Array<{
      id: string;
      condominiumId: string;
      fiscalYear: number;
      status: string;
    }>;
    categories?: Array<{
      id: string;
      budgetId: string;
      name: string;
      group: string | null;
      plannedAmount: Prisma.Decimal;
      sortOrder: number;
      isSystem: boolean;
    }>;
  } = {},
) {
  const budgets = opts.budgets ?? [];
  const categories = opts.categories ?? [];

  mockPrismaDelegates.annualBudget.findFirst.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => {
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
  );
  mockPrismaDelegates.annualBudget.findUniqueOrThrow.mockImplementation(
    async ({ where }: { where: { id: string } }) => {
      const budget = budgets.find((b) => b.id === where.id);
      if (!budget) throw new Error(`Budget not found: ${where.id}`);
      return budget;
    },
  );
  mockPrismaDelegates.budgetCategory.findMany.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => {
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
  );
  mockPrismaDelegates.expense.aggregate.mockResolvedValue({
    _sum: { amount: null },
  });
  mockPrismaDelegates.$queryRaw.mockResolvedValue([{ total: "0" }]);
}

/**
 * Reads the response body as text WITHOUT stripping a leading UTF-8 BOM.
 * `Response.text()` decodes per the WHATWG Encoding Standard's "UTF-8
 * decode" algorithm, which strips a leading BOM by spec — so it can't be
 * used to assert the BOM is actually present on the wire. Reading the raw
 * bytes and decoding with `ignoreBOM: true` preserves it instead.
 */
async function readText(res: Response): Promise<string> {
  const buffer = await res.arrayBuffer();
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(buffer);
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  jest.resetAllMocks();
});

// ---------------------------------------------------------------------------
// Tests: auth
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — auth", () => {
  it("no session → 401 Unauthorized", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const res = await GET(new Request(url({})));

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("session with no role → 401 Unauthorized", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "u1" } });

    const res = await GET(new Request(url({})));

    expect(res.status).toBe(401);
  });

  it.each(["OWNER", "TENANT", "VIEWER"])(
    "non-ADMIN role (%s) → 403 Forbidden",
    async (role) => {
      mockGetServerSession.mockResolvedValue({
        user: { id: "u1", role, condominiumId: "c1" },
      });

      const res = await GET(new Request(url({})));

      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error).toBe("Forbidden");
    },
  );

  it("ADMIN without condominiumId → 403 No condominium assigned", async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    });

    const res = await GET(new Request(url({})));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("No condominium assigned");
  });
});

// ---------------------------------------------------------------------------
// Tests: param validation (auth passes, DB never reached)
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — param validation", () => {
  beforeEach(() => {
    mockGetServerSession.mockResolvedValue(ADMIN_SESSION);
  });

  it("invalid type → 400 with the documented error", async () => {
    const res = await GET(
      new Request(
        url({
          type: "not-a-type",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
        }),
      ),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/^Invalid type\. Must be one of:/);
  });

  it("invalid format → 400 with the documented error", async () => {
    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "xml",
        }),
      ),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("format must be json, pdf, or csv");
  });

  it("missing startDate/endDate for balance-sheet → 400", async () => {
    const res = await GET(new Request(url({ type: "balance-sheet" })));

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("startDate and endDate are required");
  });

  it("invalid ISO date → 400 with the documented error", async () => {
    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "not-a-date",
          endDate: "2026-12-31",
        }),
      ),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid date format. Use ISO 8601 (YYYY-MM-DD)");
  });

  it("startDate >= endDate → 400", async () => {
    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-12-31",
          endDate: "2026-01-01",
        }),
      ),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("startDate must be before endDate");
  });

  it("budget-execution missing fiscalYear → 400", async () => {
    const res = await GET(new Request(url({ type: "budget-execution" })));

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe(
      "fiscalYear (YYYY) is required for budget-execution reports",
    );
  });
});

// ---------------------------------------------------------------------------
// Tests: format=json (type=balance-sheet)
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — format=json (type=balance-sheet)", () => {
  beforeEach(() => {
    mockGetServerSession.mockResolvedValue(ADMIN_SESSION);
  });

  it("200 — body shape matches getBalanceSheet output (Decimal fields as strings)", async () => {
    setupBalanceSheetPrisma({
      expenseGroups: [
        { category: "MAINTENANCE", amount: new Prisma.Decimal("1000") },
      ],
      queryRawResponses: [
        [{ total: "27000" }], // ordinary
        [{ total: "2100" }], // extraordinary
        [{ total: "8700" }], // reserve fund
        [{ total: "450" }], // penalty
        [{ total: "120" }], // adjustments
      ],
    });

    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "json",
        }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");

    const body = await res.json();
    expect(body.revenue.ordinaryFees).toBe("27000");
    expect(body.revenue.extraordinaryFees).toBe("2100");
    expect(body.revenue.reserveFundContributions).toBe("8700");
    expect(body.revenue.penaltyIncome).toBe("450");
    expect(body.revenue.adjustments).toBe("120");
    expect(body.revenue.total).toBe("38370"); // 27000+2100+8700+450+120
    expect(body.expenses).toEqual([
      { category: "MAINTENANCE", amount: "1000" },
    ]);
    expect(body.totalExpenses).toBe("1000");
    expect(body.netBalance).toBe("37370");
    expect(typeof body.startDate).toBe("string");
    expect(typeof body.endDate).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// Tests: format=csv (type=balance-sheet)
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — format=csv (type=balance-sheet)", () => {
  beforeEach(() => {
    mockGetServerSession.mockResolvedValue(ADMIN_SESSION);
  });

  it("200 — text/csv, attachment header, UTF-8 BOM, correct header row", async () => {
    setupBalanceSheetPrisma();

    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "csv",
        }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="balance-sheet-2026-01-01-2026-12-31.csv"',
    );

    const text = await readText(res);
    expect(text.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM
    const lines = text.slice(1).split("\n");
    expect(lines[0]).toBe("Section,Item,Amount (EUR)");
  });

  it("negative ADJUSTMENT amount keeps its sign in the CSV", async () => {
    setupBalanceSheetPrisma({
      queryRawResponses: [
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "0" }],
        [{ total: "-45" }], // adjustments (credit)
      ],
    });

    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "csv",
        }),
      ),
    );

    const text = await readText(res);
    expect(text).toContain("REVENUE,Adjustments,-45.00");
  });

  it("expense category values containing comma/quote/newline are correctly escaped", async () => {
    // ExpenseCategory is a real DB enum, but the mock bypasses that — this
    // exercises the real route's csvField escaping for arbitrary content.
    setupBalanceSheetPrisma({
      expenseGroups: [
        { category: 'A,B"C\nD', amount: new Prisma.Decimal("100") },
      ],
    });

    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "csv",
        }),
      ),
    );

    const text = await readText(res);
    expect(text).toContain('EXPENSES,"A,B""C\nD",100.00');
  });
});

// ---------------------------------------------------------------------------
// Tests: format=pdf (type=balance-sheet)
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — format=pdf (type=balance-sheet)", () => {
  beforeEach(() => {
    mockGetServerSession.mockResolvedValue(ADMIN_SESSION);
  });

  it("200 — application/pdf with attachment Content-Disposition (stubbed renderer)", async () => {
    setupBalanceSheetPrisma();
    mockRenderToStream.mockResolvedValue({ fakeStream: true });

    const res = await GET(
      new Request(
        url({
          type: "balance-sheet",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          format: "pdf",
        }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="balance-sheet-2026-01-01-2026-12-31.pdf"',
    );
    expect(mockRenderToStream).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Tests: type=budget-execution routing
// ---------------------------------------------------------------------------

describe("GET /api/reports/balance — type=budget-execution routing", () => {
  beforeEach(() => {
    mockGetServerSession.mockResolvedValue(ADMIN_SESSION);
  });

  it("format=json — 200, body shape matches getBudgetExecutionReport output", async () => {
    setupBudgetExecutionPrisma({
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

    const res = await GET(
      new Request(
        url({ type: "budget-execution", fiscalYear: "2026", format: "json" }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");

    const body = await res.json();
    expect(body.fiscalYear).toBe(2026);
    expect(body.execution.categories).toHaveLength(1);
    expect(body.execution.categories[0].name).toBe("Maintenance");
    expect(body.execution.categories[0].plannedAmount).toBe("1000");
    expect(typeof body.income.totalCollected).toBe("string");
    expect(typeof body.reserveFund.closingBalance).toBe("string");
  });

  it("format=csv — 200, BOM + header row, routed to the budget-execution CSV shape", async () => {
    setupBudgetExecutionPrisma({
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

    const res = await GET(
      new Request(
        url({ type: "budget-execution", fiscalYear: "2026", format: "csv" }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="budget-execution-2026.csv"',
    );

    const text = await readText(res);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split("\n");
    expect(lines[0]).toBe(
      "Section,Category,Group,IsSystem,Planned (EUR),Actual (EUR),Variance (EUR),% Used",
    );
    expect(text).toContain('"Cleaning, ""Extra"""');
    expect(text).toContain("INCOME");
    expect(text).toContain("RESERVE FUND");
  });

  // NOTE on #298 (require() → dynamic import() of @react-pdf/renderer): this
  // test covers the budget-execution PDF response shape, which had no test
  // driving the real route handler before this fix. It does NOT prove the
  // require()-vs-import() fix itself — jest.mock("@react-pdf/renderer", ...)
  // intercepts Jest's module registry the same way regardless of whether the
  // route source says `require(...)` or `await import(...)`, so this test
  // would pass identically against the pre-fix code. The bug only exists in
  // a real Node/Next module loader (require() rejecting an ESM-only
  // package), which Jest's CJS-only mocked registry can't reproduce either
  // way. The regression test for the actual fix is the E2E spec
  // (`e2e/tests/10-reports.spec.ts` — "PDF export endpoint returns
  // application/pdf"), which failed against the pre-fix `require()` code in
  // CI (#290/#297) and is tightened in this PR to require a strict 200.
  it("format=pdf — 200, application/pdf with attachment Content-Disposition (stubbed renderer, #298)", async () => {
    setupBudgetExecutionPrisma({
      budgets: [
        { id: "b3", condominiumId: "c1", fiscalYear: 2026, status: "ACTIVE" },
      ],
      categories: [
        {
          id: "cat1",
          budgetId: "b3",
          name: "Maintenance",
          group: null,
          plannedAmount: new Prisma.Decimal(1000),
          sortOrder: 0,
          isSystem: false,
        },
      ],
    });
    mockRenderToStream.mockResolvedValue({ fakeStream: true });

    const res = await GET(
      new Request(
        url({ type: "budget-execution", fiscalYear: "2026", format: "pdf" }),
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="budget-execution-2026.pdf"',
    );
    expect(mockRenderToStream).toHaveBeenCalledTimes(1);
  });
});
