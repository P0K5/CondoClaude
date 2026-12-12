/**
 * Unit tests for services/budget-category.service.ts
 *
 * Uses a hand-rolled in-memory mock of PrismaClient — no real database required.
 * Run with: `npx tsx services/__tests__/budget-category.service.test.ts`
 */

import { Prisma } from "@prisma/client";
import type { PrismaClient, BudgetCategory } from "@prisma/client";
import {
  createCategory,
  updateCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  copyFromPreviousBudget,
  getCategorySummary,
  getSystemCategory,
} from "../budget-category.service";

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockBudget = {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  version: number;
  status: string;
};

type MockCategory = {
  id: string;
  budgetId: string;
  name: string;
  group: string | null;
  plannedAmount: Prisma.Decimal;
  sortOrder: number;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

// ---------------------------------------------------------------------------
// In-memory Prisma mock
// ---------------------------------------------------------------------------

function buildPrismaMock(
  opts: {
    budgets?: MockBudget[];
    categories?: MockCategory[];
  } = {},
) {
  const budgets: MockBudget[] = opts.budgets ? [...opts.budgets] : [];
  const categories: MockCategory[] = opts.categories
    ? [...opts.categories]
    : [];
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  const annualBudgetDelegate = {
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = budgets.find((b) => b.id === w["id"]);
      if (!found) throw new Error(`AnnualBudget not found: ${w["id"]}`);
      return found;
    },
  };

  const budgetCategoryDelegate = {
    findFirst: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const matched = categories.filter((c) => {
        if (w["budgetId"] !== undefined && c.budgetId !== w["budgetId"])
          return false;
        if (w["isSystem"] !== undefined && c.isSystem !== w["isSystem"])
          return false;
        return true;
      });
      return matched.length > 0 ? matched[0]! : null;
    },
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = categories.find((c) => c.id === w["id"]);
      if (!found) throw new Error(`BudgetCategory not found: ${w["id"]}`);
      return found;
    },
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const category: MockCategory = {
        id: nextId("cat"),
        budgetId: d["budgetId"] as string,
        name: d["name"] as string,
        group: (d["group"] as string | null) ?? null,
        plannedAmount: d["plannedAmount"] as Prisma.Decimal,
        sortOrder: (d["sortOrder"] as number) ?? 0,
        isSystem: (d["isSystem"] as boolean) ?? false,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };
      categories.push(category);
      return category;
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const d = data as Record<string, unknown>;
      const idx = categories.findIndex((c) => c.id === w["id"]);
      if (idx === -1) throw new Error(`BudgetCategory not found: ${w["id"]}`);
      const updated: MockCategory = { ...categories[idx]! };
      if (d["name"] !== undefined) updated.name = d["name"] as string;
      if (d["group"] !== undefined) updated.group = d["group"] as string | null;
      if (d["plannedAmount"] !== undefined)
        updated.plannedAmount = d["plannedAmount"] as Prisma.Decimal;
      if (d["sortOrder"] !== undefined)
        updated.sortOrder = d["sortOrder"] as number;
      updated.updatedAt = new Date();
      categories[idx] = updated;
      return updated;
    },
    delete: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = categories.findIndex((c) => c.id === w["id"]);
      if (idx === -1) throw new Error(`BudgetCategory not found: ${w["id"]}`);
      const deleted = categories[idx]!;
      categories.splice(idx, 1);
      return deleted;
    },
    findMany: async ({
      where = {},
      orderBy,
      select: _sel,
    }: Record<string, unknown> = {}) => {
      const w = where as Record<string, unknown>;
      let results = categories.filter((c) => {
        if (w["budgetId"] !== undefined && c.budgetId !== w["budgetId"])
          return false;
        if (w["isSystem"] !== undefined && c.isSystem !== w["isSystem"])
          return false;
        return true;
      });
      // Apply orderBy sortOrder asc if present
      if (
        orderBy &&
        (orderBy as Record<string, unknown>)["sortOrder"] === "asc"
      ) {
        results = [...results].sort((a, b) => a.sortOrder - b.sortOrder);
      }
      return results;
    },
  };

  const mock = {
    annualBudget: annualBudgetDelegate,
    budgetCategory: budgetCategoryDelegate,
    _categories: () => categories,
  };

  return mock as unknown as PrismaClient & {
    _categories: () => MockCategory[];
  };
}

// ---------------------------------------------------------------------------
// Helper factories
// ---------------------------------------------------------------------------

function makeDraftBudget(id: string): MockBudget {
  return {
    id,
    condominiumId: "condo-1",
    fiscalYear: 2026,
    version: 1,
    status: "DRAFT",
  };
}

function makeActiveBudget(id: string): MockBudget {
  return {
    id,
    condominiumId: "condo-1",
    fiscalYear: 2026,
    version: 1,
    status: "ACTIVE",
  };
}

function makeCategory(
  overrides: Partial<MockCategory> & { id: string; budgetId: string },
): MockCategory {
  return {
    name: "Test Category",
    group: null,
    plannedAmount: new Prisma.Decimal(100),
    sortOrder: 0,
    isSystem: false,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function assertThrows(
  fn: () => Promise<unknown>,
  matchText?: string,
): Promise<void> {
  let threw = false;
  let errorMessage = "";
  try {
    await fn();
  } catch (err) {
    threw = true;
    errorMessage = err instanceof Error ? err.message : String(err);
  }
  if (!threw) {
    throw new Error("Expected function to throw, but it did not");
  }
  if (matchText && !errorMessage.includes(matchText)) {
    throw new Error(
      `Expected error to contain "${matchText}" but got: "${errorMessage}"`,
    );
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning budget-category.service tests...\n");

  // ── createCategory ────────────────────────────────────────────────────────

  await test("createCategory: creates a category in DRAFT budget", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });
    const result = await createCategory(prisma, {
      name: "Maintenance",
      budgetId: "b1",
      plannedAmount: 500,
    });
    assert(
      result.name === "Maintenance",
      `Expected name Maintenance, got ${result.name}`,
    );
    assert(
      result.budgetId === "b1",
      `Expected budgetId b1, got ${result.budgetId}`,
    );
    assert(result.isSystem === false, "Expected isSystem false");
    assert(
      result.plannedAmount.equals(new Prisma.Decimal(500)),
      `Expected plannedAmount 500, got ${result.plannedAmount}`,
    );
  });

  await test('createCategory: auto-creates system "Others" category on first user-category creation', async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });
    await createCategory(prisma, { name: "Maintenance", budgetId: "b1" });

    const all = prisma._categories();
    assert(
      all.length === 2,
      `Expected 2 categories (user + system), got ${all.length}`,
    );

    const systemCat = all.find((c) => c.isSystem);
    assert(systemCat !== undefined, "Expected a system category to be created");
    assert(
      systemCat!.name === "Others",
      `Expected name Others, got ${systemCat!.name}`,
    );
    assert(
      systemCat!.sortOrder === 2147483647,
      `Expected sortOrder MAX_INT, got ${systemCat!.sortOrder}`,
    );
    assert(
      systemCat!.plannedAmount.equals(new Prisma.Decimal(0)),
      `Expected plannedAmount 0, got ${systemCat!.plannedAmount}`,
    );
  });

  await test("createCategory: does NOT create second system category if one already exists", async () => {
    const existingSystem = makeCategory({
      id: "sys-1",
      budgetId: "b1",
      name: "Others",
      sortOrder: 2147483647,
      isSystem: true,
      plannedAmount: new Prisma.Decimal(0),
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [existingSystem],
    });

    await createCategory(prisma, { name: "New Category", budgetId: "b1" });

    const systemCats = prisma._categories().filter((c) => c.isSystem);
    assert(
      systemCats.length === 1,
      `Expected 1 system category, got ${systemCats.length}`,
    );
  });

  await test("createCategory: throws when budget is ACTIVE", async () => {
    const prisma = buildPrismaMock({ budgets: [makeActiveBudget("b1")] });
    await assertThrows(
      () => createCategory(prisma, { name: "Maintenance", budgetId: "b1" }),
      "ACTIVE",
    );
  });

  await test("createCategory: uses default plannedAmount 0 when not provided", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });
    const result = await createCategory(prisma, {
      name: "Maintenance",
      budgetId: "b1",
    });
    assert(
      result.plannedAmount.equals(new Prisma.Decimal(0)),
      `Expected plannedAmount 0, got ${result.plannedAmount}`,
    );
  });

  await test("createCategory: stores group when provided", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });
    const result = await createCategory(prisma, {
      name: "Maintenance",
      budgetId: "b1",
      group: "Operations",
    });
    assert(
      result.group === "Operations",
      `Expected group Operations, got ${result.group}`,
    );
  });

  // ── updateCategory ────────────────────────────────────────────────────────

  await test("updateCategory: updates name of a user category", async () => {
    const cat = makeCategory({ id: "cat-1", budgetId: "b1", name: "Old Name" });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [cat],
    });
    const result = await updateCategory(prisma, "cat-1", { name: "New Name" });
    assert(
      result.name === "New Name",
      `Expected name New Name, got ${result.name}`,
    );
  });

  await test("updateCategory: updates plannedAmount of a user category", async () => {
    const cat = makeCategory({
      id: "cat-1",
      budgetId: "b1",
      plannedAmount: new Prisma.Decimal(100),
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [cat],
    });
    const result = await updateCategory(prisma, "cat-1", {
      plannedAmount: 250,
    });
    assert(
      result.plannedAmount.equals(new Prisma.Decimal(250)),
      `Expected plannedAmount 250, got ${result.plannedAmount}`,
    );
  });

  await test("updateCategory: updates group of a user category", async () => {
    const cat = makeCategory({ id: "cat-1", budgetId: "b1", group: null });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [cat],
    });
    const result = await updateCategory(prisma, "cat-1", {
      group: "Infrastructure",
    });
    assert(
      result.group === "Infrastructure",
      `Expected group Infrastructure, got ${result.group}`,
    );
  });

  await test("updateCategory: throws when trying to rename system category", async () => {
    const sysCat = makeCategory({
      id: "sys-1",
      budgetId: "b1",
      name: "Others",
      isSystem: true,
      sortOrder: 2147483647,
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [sysCat],
    });
    await assertThrows(
      () => updateCategory(prisma, "sys-1", { name: "Renamed Others" }),
      "cannot be renamed",
    );
  });

  await test("updateCategory: allows updating plannedAmount of system category", async () => {
    const sysCat = makeCategory({
      id: "sys-1",
      budgetId: "b1",
      name: "Others",
      isSystem: true,
      sortOrder: 2147483647,
      plannedAmount: new Prisma.Decimal(0),
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [sysCat],
    });
    const result = await updateCategory(prisma, "sys-1", { plannedAmount: 50 });
    assert(
      result.plannedAmount.equals(new Prisma.Decimal(50)),
      `Expected plannedAmount 50, got ${result.plannedAmount}`,
    );
  });

  await test("updateCategory: allows updating group of system category", async () => {
    const sysCat = makeCategory({
      id: "sys-1",
      budgetId: "b1",
      name: "Others",
      isSystem: true,
      sortOrder: 2147483647,
      group: null,
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [sysCat],
    });
    const result = await updateCategory(prisma, "sys-1", { group: "Misc" });
    assert(result.group === "Misc", `Expected group Misc, got ${result.group}`);
  });

  await test("updateCategory: throws when budget is not DRAFT", async () => {
    const cat = makeCategory({ id: "cat-1", budgetId: "b1" });
    const prisma = buildPrismaMock({
      budgets: [makeActiveBudget("b1")],
      categories: [cat],
    });
    await assertThrows(
      () => updateCategory(prisma, "cat-1", { name: "New Name" }),
      "ACTIVE",
    );
  });

  // ── deleteCategory ────────────────────────────────────────────────────────

  await test("deleteCategory: deletes a user category from DRAFT budget", async () => {
    const cat = makeCategory({ id: "cat-1", budgetId: "b1" });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [cat],
    });
    await deleteCategory(prisma, "cat-1");
    assert(prisma._categories().length === 0, "category should be deleted");
  });

  await test("deleteCategory: throws when trying to delete system category", async () => {
    const sysCat = makeCategory({
      id: "sys-1",
      budgetId: "b1",
      name: "Others",
      isSystem: true,
      sortOrder: 2147483647,
    });
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories: [sysCat],
    });
    await assertThrows(
      () => deleteCategory(prisma, "sys-1"),
      "cannot be deleted",
    );
  });

  await test("deleteCategory: throws when budget is not DRAFT", async () => {
    const cat = makeCategory({ id: "cat-1", budgetId: "b1" });
    const prisma = buildPrismaMock({
      budgets: [makeActiveBudget("b1")],
      categories: [cat],
    });
    await assertThrows(() => deleteCategory(prisma, "cat-1"), "ACTIVE");
  });

  // ── listCategories ────────────────────────────────────────────────────────

  await test("listCategories: returns categories ordered by sortOrder ascending", async () => {
    const categories = [
      makeCategory({ id: "cat-3", budgetId: "b1", sortOrder: 2, name: "C" }),
      makeCategory({ id: "cat-1", budgetId: "b1", sortOrder: 0, name: "A" }),
      makeCategory({ id: "cat-2", budgetId: "b1", sortOrder: 1, name: "B" }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });
    const result = await listCategories(prisma, "b1");
    assert(result[0]!.name === "A", `Expected first A, got ${result[0]!.name}`);
    assert(
      result[1]!.name === "B",
      `Expected second B, got ${result[1]!.name}`,
    );
    assert(result[2]!.name === "C", `Expected third C, got ${result[2]!.name}`);
  });

  await test("listCategories: system category sorts last due to MAX_INT sortOrder", async () => {
    const categories = [
      makeCategory({
        id: "sys-1",
        budgetId: "b1",
        name: "Others",
        sortOrder: 2147483647,
        isSystem: true,
      }),
      makeCategory({
        id: "cat-1",
        budgetId: "b1",
        name: "Maintenance",
        sortOrder: 0,
      }),
      makeCategory({
        id: "cat-2",
        budgetId: "b1",
        name: "Utilities",
        sortOrder: 1,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });
    const result = await listCategories(prisma, "b1");
    const last = result[result.length - 1]!;
    assert(last.isSystem === true, "Last category should be system category");
    assert(
      last.name === "Others",
      `Last category should be Others, got ${last.name}`,
    );
  });

  await test("listCategories: returns empty array when budget has no categories", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });
    const result = await listCategories(prisma, "b1");
    assert(result.length === 0, `Expected 0 categories, got ${result.length}`);
  });

  await test("listCategories: only returns categories for the specified budget", async () => {
    const categories = [
      makeCategory({ id: "cat-1", budgetId: "b1", name: "B1 Cat" }),
      makeCategory({ id: "cat-2", budgetId: "b2", name: "B2 Cat" }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeDraftBudget("b2")],
      categories,
    });
    const result = await listCategories(prisma, "b1");
    assert(
      result.length === 1,
      `Expected 1 category for b1, got ${result.length}`,
    );
    assert(result[0]!.id === "cat-1", `Expected cat-1, got ${result[0]!.id}`);
  });

  // ── reorderCategories ─────────────────────────────────────────────────────

  await test("reorderCategories: updates sortOrder of user categories in given order", async () => {
    const categories = [
      makeCategory({ id: "cat-1", budgetId: "b1", sortOrder: 0, name: "A" }),
      makeCategory({ id: "cat-2", budgetId: "b1", sortOrder: 1, name: "B" }),
      makeCategory({ id: "cat-3", budgetId: "b1", sortOrder: 2, name: "C" }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    // Reverse order: C (idx 0), B (idx 1), A (idx 2)
    await reorderCategories(prisma, "b1", ["cat-3", "cat-2", "cat-1"]);

    const all = prisma._categories();
    const catC = all.find((c) => c.id === "cat-3")!;
    const catB = all.find((c) => c.id === "cat-2")!;
    const catA = all.find((c) => c.id === "cat-1")!;

    assert(
      catC.sortOrder === 0,
      `catC sortOrder should be 0, got ${catC.sortOrder}`,
    );
    assert(
      catB.sortOrder === 1,
      `catB sortOrder should be 1, got ${catB.sortOrder}`,
    );
    assert(
      catA.sortOrder === 2,
      `catA sortOrder should be 2, got ${catA.sortOrder}`,
    );
  });

  await test("reorderCategories: ignores system category IDs in orderedIds", async () => {
    const categories = [
      makeCategory({ id: "cat-1", budgetId: "b1", sortOrder: 0 }),
      makeCategory({
        id: "sys-1",
        budgetId: "b1",
        sortOrder: 2147483647,
        name: "Others",
        isSystem: true,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    // Include system category in orderedIds — should be silently ignored
    await reorderCategories(prisma, "b1", ["sys-1", "cat-1"]);

    const sysCat = prisma._categories().find((c) => c.id === "sys-1")!;
    assert(
      sysCat.sortOrder === 2147483647,
      `System category sortOrder should remain MAX_INT, got ${sysCat.sortOrder}`,
    );
  });

  // ── copyFromPreviousBudget ────────────────────────────────────────────────

  await test("copyFromPreviousBudget: copies names, groups, sortOrder from source", async () => {
    const sourceCats = [
      makeCategory({
        id: "src-1",
        budgetId: "b1",
        name: "Maintenance",
        group: "Ops",
        sortOrder: 0,
        plannedAmount: new Prisma.Decimal(500),
      }),
      makeCategory({
        id: "src-2",
        budgetId: "b1",
        name: "Utilities",
        group: null,
        sortOrder: 1,
        plannedAmount: new Prisma.Decimal(300),
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeDraftBudget("b2")],
      categories: sourceCats,
    });

    const created = await copyFromPreviousBudget(prisma, "b1", "b2");

    assert(
      created.length === 2,
      `Expected 2 user categories, got ${created.length}`,
    );
    assert(
      created[0]!.name === "Maintenance",
      `First cat name should be Maintenance, got ${created[0]!.name}`,
    );
    assert(
      created[0]!.group === "Ops",
      `First cat group should be Ops, got ${created[0]!.group}`,
    );
    assert(
      created[0]!.sortOrder === 0,
      `First cat sortOrder should be 0, got ${created[0]!.sortOrder}`,
    );
    assert(
      created[1]!.name === "Utilities",
      `Second cat name should be Utilities, got ${created[1]!.name}`,
    );
  });

  await test("copyFromPreviousBudget: does NOT copy plannedAmounts (reset to 0)", async () => {
    const sourceCats = [
      makeCategory({
        id: "src-1",
        budgetId: "b1",
        name: "Maintenance",
        plannedAmount: new Prisma.Decimal(500),
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeDraftBudget("b2")],
      categories: sourceCats,
    });

    const created = await copyFromPreviousBudget(prisma, "b1", "b2");

    assert(
      created[0]!.plannedAmount.equals(new Prisma.Decimal(0)),
      `Expected plannedAmount 0, got ${created[0]!.plannedAmount}`,
    );
  });

  await test('copyFromPreviousBudget: creates fresh system "Others" on target (not from source)', async () => {
    const sourceCats = [
      makeCategory({ id: "src-1", budgetId: "b1", name: "Maintenance" }),
      makeCategory({
        id: "src-sys",
        budgetId: "b1",
        name: "Others",
        isSystem: true,
        sortOrder: 2147483647,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeDraftBudget("b2")],
      categories: sourceCats,
    });

    await copyFromPreviousBudget(prisma, "b1", "b2");

    const targetCats = prisma._categories().filter((c) => c.budgetId === "b2");
    const systemCats = targetCats.filter((c) => c.isSystem);
    assert(
      systemCats.length === 1,
      `Expected 1 system category on target, got ${systemCats.length}`,
    );
    assert(
      systemCats[0]!.name === "Others",
      `System cat name should be Others, got ${systemCats[0]!.name}`,
    );
    assert(
      systemCats[0]!.plannedAmount.equals(new Prisma.Decimal(0)),
      `System cat plannedAmount should be 0, got ${systemCats[0]!.plannedAmount}`,
    );
  });

  await test("copyFromPreviousBudget: throws when target budget is not DRAFT", async () => {
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeActiveBudget("b2")],
    });
    await assertThrows(
      () => copyFromPreviousBudget(prisma, "b1", "b2"),
      "ACTIVE",
    );
  });

  await test('copyFromPreviousBudget: creates system "Others" even when source has no user categories', async () => {
    // Source only has a system category — no user categories to copy
    const sourceCats = [
      makeCategory({
        id: "src-sys",
        budgetId: "b1",
        name: "Others",
        isSystem: true,
        sortOrder: 2147483647,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1"), makeDraftBudget("b2")],
      categories: sourceCats,
    });

    const created = await copyFromPreviousBudget(prisma, "b1", "b2");

    assert(
      created.length === 0,
      `Expected 0 user categories returned, got ${created.length}`,
    );
    const targetSystemCats = prisma
      ._categories()
      .filter((c) => c.budgetId === "b2" && c.isSystem);
    assert(
      targetSystemCats.length === 1,
      `Expected 1 system category on target, got ${targetSystemCats.length}`,
    );
  });

  // ── getCategorySummary ────────────────────────────────────────────────────

  await test("getCategorySummary: returns total planned amount and count", async () => {
    const categories = [
      makeCategory({
        id: "cat-1",
        budgetId: "b1",
        plannedAmount: new Prisma.Decimal(100),
      }),
      makeCategory({
        id: "cat-2",
        budgetId: "b1",
        plannedAmount: new Prisma.Decimal(200),
      }),
      makeCategory({
        id: "cat-3",
        budgetId: "b1",
        plannedAmount: new Prisma.Decimal(50),
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    const summary = await getCategorySummary(prisma, "b1");

    assert(summary.count === 3, `Expected count 3, got ${summary.count}`);
    assert(
      summary.totalPlannedAmount.equals(new Prisma.Decimal(350)),
      `Expected total 350, got ${summary.totalPlannedAmount}`,
    );
  });

  await test("getCategorySummary: returns zero total and count when no categories", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });

    const summary = await getCategorySummary(prisma, "b1");

    assert(summary.count === 0, `Expected count 0, got ${summary.count}`);
    assert(
      summary.totalPlannedAmount.equals(new Prisma.Decimal(0)),
      `Expected total 0, got ${summary.totalPlannedAmount}`,
    );
  });

  await test("getCategorySummary: includes system category in totals", async () => {
    const categories = [
      makeCategory({
        id: "cat-1",
        budgetId: "b1",
        plannedAmount: new Prisma.Decimal(200),
      }),
      makeCategory({
        id: "sys-1",
        budgetId: "b1",
        name: "Others",
        isSystem: true,
        sortOrder: 2147483647,
        plannedAmount: new Prisma.Decimal(50),
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    const summary = await getCategorySummary(prisma, "b1");

    assert(summary.count === 2, `Expected count 2, got ${summary.count}`);
    assert(
      summary.totalPlannedAmount.equals(new Prisma.Decimal(250)),
      `Expected total 250, got ${summary.totalPlannedAmount}`,
    );
  });

  // ── getSystemCategory ─────────────────────────────────────────────────────

  await test('getSystemCategory: returns system "Others" category when it exists', async () => {
    const categories = [
      makeCategory({ id: "cat-1", budgetId: "b1", name: "Maintenance" }),
      makeCategory({
        id: "sys-1",
        budgetId: "b1",
        name: "Others",
        isSystem: true,
        sortOrder: 2147483647,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    const result = await getSystemCategory(prisma, "b1");

    assert(result !== null, "Expected a system category, got null");
    assert(result!.isSystem === true, "Expected isSystem true");
    assert(
      result!.name === "Others",
      `Expected name Others, got ${result!.name}`,
    );
  });

  await test("getSystemCategory: returns null when budget has no categories", async () => {
    const prisma = buildPrismaMock({ budgets: [makeDraftBudget("b1")] });

    const result = await getSystemCategory(prisma, "b1");

    assert(result === null, `Expected null, got ${JSON.stringify(result)}`);
  });

  await test("getSystemCategory: returns null when budget has only user categories", async () => {
    const categories = [
      makeCategory({
        id: "cat-1",
        budgetId: "b1",
        name: "Maintenance",
        isSystem: false,
      }),
    ];
    const prisma = buildPrismaMock({
      budgets: [makeDraftBudget("b1")],
      categories,
    });

    const result = await getSystemCategory(prisma, "b1");

    assert(result === null, `Expected null, got ${JSON.stringify(result)}`);
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
