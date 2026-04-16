/**
 * Unit tests for services/expense.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/expense.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

// Set dummy env vars before any imports that touch Supabase
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

import { Prisma } from '@prisma/client';
import type { PrismaClient, ExpenseCategory } from '@prisma/client';

// ---------------------------------------------------------------------------
// Minimal in-memory mock types
// ---------------------------------------------------------------------------

type MockExpense = {
  id: string;
  condominiumId: string;
  category: ExpenseCategory;
  description: string;
  amount: Prisma.Decimal;
  date: Date;
  supplier: string | null;
  invoiceNumber: string | null;
  attachmentUrl: string | null;
  registeredById: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockAttachment = {
  id: string;
  expenseId: string;
  url: string;
  filename: string | null;
  mimeType: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockUser = {
  id: string;
  name: string | null;
  email: string;
};

const BASE_DATE = new Date('2026-03-15T00:00:00Z');

function makeExpense(overrides: Partial<MockExpense> = {}): MockExpense {
  return {
    id: 'exp-1',
    condominiumId: 'condo-1',
    category: 'MAINTENANCE' as ExpenseCategory,
    description: 'Plumbing repair in common area',
    amount: new Prisma.Decimal('350.00'),
    date: BASE_DATE,
    supplier: 'ABC Plumbing',
    invoiceNumber: 'INV-2026-001',
    attachmentUrl: null,
    registeredById: 'user-1',
    deletedAt: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makeAttachment(overrides: Partial<MockAttachment> = {}): MockAttachment {
  return {
    id: 'att-1',
    expenseId: 'exp-1',
    url: 'https://storage.example.com/expenses/condo-1/2026/abc-invoice.pdf',
    filename: 'invoice.pdf',
    mimeType: 'application/pdf',
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

const defaultUser: MockUser = { id: 'user-1', name: 'Admin User', email: 'admin@test.com' };

// ---------------------------------------------------------------------------
// In-memory Prisma mock
// ---------------------------------------------------------------------------

function buildPrismaMock(
  initialExpenses: MockExpense[] = [],
  initialAttachments: MockAttachment[] = [],
  users: MockUser[] = [defaultUser],
) {
  let expenses = [...initialExpenses];
  let attachments = [...initialAttachments];
  let idCounter = 100;

  function matchWhere(item: any, where: any): boolean {
    if (!where) return true;
    for (const [key, val] of Object.entries(where)) {
      if (key === 'AND') {
        return (val as any[]).every((cond: any) => matchWhere(item, cond));
      }
      if (key === 'OR') {
        return (val as any[]).some((cond: any) => matchWhere(item, cond));
      }
      if (key === 'NOT') {
        return !matchWhere(item, val);
      }

      const itemVal = item[key];

      if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date) && !(val instanceof Prisma.Decimal)) {
        // Prisma operators
        if ('equals' in val && itemVal !== val.equals) return false;
        if ('not' in val) {
          if (typeof val.not === 'object' && val.not !== null) {
            if (matchWhere({ [key]: itemVal }, { [key]: val.not })) return false;
          } else if (itemVal === val.not) return false;
        }
        if ('in' in val && !val.in.includes(itemVal)) return false;
        if ('contains' in val) {
          const mode = val.mode === 'insensitive' ? 'i' : '';
          const regex = new RegExp(val.contains, mode);
          if (typeof itemVal !== 'string' || !regex.test(itemVal)) return false;
        }
        if ('gte' in val) {
          if (itemVal instanceof Date && val.gte instanceof Date) {
            if (itemVal < val.gte) return false;
          } else if (itemVal instanceof Prisma.Decimal) {
            if (itemVal.lt(new Prisma.Decimal(String(val.gte)))) return false;
          } else if (itemVal < val.gte) return false;
        }
        if ('lte' in val) {
          if (itemVal instanceof Date && val.lte instanceof Date) {
            if (itemVal > val.lte) return false;
          } else if (itemVal instanceof Prisma.Decimal) {
            if (itemVal.gt(new Prisma.Decimal(String(val.lte)))) return false;
          } else if (itemVal > val.lte) return false;
        }
        continue;
      }

      // Decimal comparison
      if (itemVal instanceof Prisma.Decimal && val instanceof Prisma.Decimal) {
        if (!itemVal.equals(val)) return false;
        continue;
      }

      // Direct equality
      if (itemVal instanceof Date && val instanceof Date) {
        if (itemVal.getTime() !== val.getTime()) return false;
      } else if (itemVal !== val) {
        return false;
      }
    }
    return true;
  }

  function enrichExpense(exp: MockExpense) {
    const user = users.find((u) => u.id === exp.registeredById) ?? defaultUser;
    return {
      ...exp,
      registeredBy: { id: user.id, name: user.name, email: user.email },
      attachments: attachments.filter((a) => a.expenseId === exp.id),
    };
  }

  function applySort(items: any[], orderBy: any): any[] {
    if (!orderBy) return items;
    const entries = Object.entries(orderBy);
    if (entries.length === 0) return items;
    const [key, dir] = entries[0] as [string, any];

    // Handle nested _sum ordering
    if (typeof dir === 'object' && dir !== null) {
      return items; // Skip complex sorting for group by
    }

    return [...items].sort((a, b) => {
      const aVal = a[key];
      const bVal = b[key];
      if (aVal instanceof Date && bVal instanceof Date) {
        return dir === 'asc' ? aVal.getTime() - bVal.getTime() : bVal.getTime() - aVal.getTime();
      }
      if (typeof aVal === 'string') {
        return dir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return dir === 'asc' ? (aVal > bVal ? 1 : -1) : (aVal < bVal ? 1 : -1);
    });
  }

  const mock = {
    expense: {
      create({ data, include }: any) {
        const id = data.id ?? `exp-${++idCounter}`;
        const now = new Date();
        const expense: MockExpense = {
          id,
          condominiumId: data.condominiumId,
          category: data.category,
          description: data.description,
          amount: data.amount instanceof Prisma.Decimal ? data.amount : new Prisma.Decimal(String(data.amount)),
          date: data.date instanceof Date ? data.date : new Date(data.date),
          supplier: data.supplier ?? null,
          invoiceNumber: data.invoiceNumber ?? null,
          attachmentUrl: data.attachmentUrl ?? null,
          registeredById: data.registeredById,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        expenses.push(expense);
        return include ? enrichExpense(expense) : expense;
      },

      findFirst({ where, include, select }: any) {
        const found = expenses.find((e) => matchWhere(e, where));
        if (!found) return null;
        if (select) {
          const result: any = {};
          for (const key of Object.keys(select)) {
            if (key === 'attachments') {
              result.attachments = attachments.filter((a) => a.expenseId === found.id);
            } else {
              result[key] = (found as any)[key];
            }
          }
          return result;
        }
        return include ? enrichExpense(found) : found;
      },

      findUnique({ where, include }: any) {
        const found = expenses.find((e) => e.id === where.id);
        if (!found) return null;
        return include ? enrichExpense(found) : found;
      },

      findMany({ where, include, orderBy, skip, take, distinct, select }: any) {
        let filtered = expenses.filter((e) => matchWhere(e, where));
        filtered = applySort(filtered, orderBy);
        if (skip) filtered = filtered.slice(skip);
        if (take) filtered = filtered.slice(0, take);

        if (distinct) {
          const seen = new Set();
          filtered = filtered.filter((e) => {
            const key = distinct.map((d: string) => (e as any)[d]).join('|');
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }

        if (select) {
          return filtered.map((e) => {
            const result: any = {};
            for (const key of Object.keys(select)) {
              result[key] = (e as any)[key];
            }
            return result;
          });
        }

        return include ? filtered.map(enrichExpense) : filtered;
      },

      count({ where }: any) {
        return expenses.filter((e) => matchWhere(e, where)).length;
      },

      update({ where, data, include }: any) {
        const idx = expenses.findIndex((e) => e.id === where.id);
        if (idx < 0) throw new Error('Record not found');
        const updated = { ...expenses[idx]! };
        for (const [key, val] of Object.entries(data)) {
          if (val !== undefined) (updated as any)[key] = val;
        }
        updated.updatedAt = new Date();
        expenses[idx] = updated;
        return include ? enrichExpense(updated) : updated;
      },

      aggregate({ where, _sum, _count }: any) {
        const filtered = expenses.filter((e) => matchWhere(e, where));
        const result: any = {};
        if (_sum) {
          result._sum = {};
          for (const field of Object.keys(_sum)) {
            let total = new Prisma.Decimal(0);
            for (const e of filtered) {
              total = total.add((e as any)[field] ?? new Prisma.Decimal(0));
            }
            result._sum[field] = filtered.length > 0 ? total : null;
          }
        }
        if (_count !== undefined) {
          result._count = filtered.length;
        }
        return result;
      },

      groupBy({ by, where, _sum, orderBy, take }: any) {
        const filtered = expenses.filter((e) => matchWhere(e, where));
        const groups = new Map<string, typeof filtered>();

        for (const e of filtered) {
          const key = by.map((b: string) => (e as any)[b]).join('|');
          const group = groups.get(key) ?? [];
          group.push(e);
          groups.set(key, group);
        }

        let results: any[] = [];
        for (const [, group] of groups) {
          const row: any = {};
          for (const b of by) {
            row[b] = (group[0] as any)[b];
          }
          if (_sum) {
            row._sum = {};
            for (const field of Object.keys(_sum)) {
              let total = new Prisma.Decimal(0);
              for (const e of group) {
                total = total.add((e as any)[field] ?? new Prisma.Decimal(0));
              }
              row._sum[field] = total;
            }
          }
          results.push(row);
        }

        // Sort by _sum amount desc
        if (orderBy?._sum?.amount === 'desc') {
          results.sort((a, b) => {
            const aVal = a._sum?.amount ?? new Prisma.Decimal(0);
            const bVal = b._sum?.amount ?? new Prisma.Decimal(0);
            return bVal.cmp(aVal);
          });
        }

        if (take) results = results.slice(0, take);
        return results;
      },
    },

    expenseAttachment: {
      create({ data }: any) {
        const id = data.id ?? `att-${++idCounter}`;
        const att: MockAttachment = {
          id,
          expenseId: data.expenseId,
          url: data.url,
          filename: data.filename ?? null,
          mimeType: data.mimeType ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        attachments.push(att);
        return att;
      },

      deleteMany({ where }: any) {
        const before = attachments.length;
        attachments = attachments.filter((a) => {
          if (where.expenseId && a.expenseId !== where.expenseId) return true;
          if (where.id?.in && !where.id.in.includes(a.id)) return true;
          return false;
        });
        return { count: before - attachments.length };
      },
    },

    // Expose for test assertions
    _expenses: () => expenses,
    _attachments: () => attachments,
  };

  return mock as unknown as PrismaClient & {
    _expenses: () => MockExpense[];
    _attachments: () => MockAttachment[];
  };
}

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ✗ ${name}`);
      console.error(`    ${err.message}`);
      failed++;
    }
  }

  function assert(condition: boolean, message: string): asserts condition {
    if (!condition) throw new Error(`Assertion failed: ${message}`);
  }

  console.log('\n── expense.service.ts ──────────────────────────────────────');

  // We import service functions that don't depend on storage
  // (storage-dependent functions like createExpense with attachments would
  // require mocking the storage module, which we test via the service interface)
  const {
    getExpenses,
    getExpenseById,
    softDeleteExpense,
    getExpenseStats,
    listSuppliers,
  } = await import('../expense.service');

  // ── getExpenses ──

  await test('getExpenses returns paginated results', async () => {
    const exp1 = makeExpense({ id: 'exp-1', date: new Date('2026-03-15') });
    const exp2 = makeExpense({ id: 'exp-2', description: 'Monthly cleaning', category: 'CLEANING' as ExpenseCategory, date: new Date('2026-03-10') });
    const exp3 = makeExpense({ id: 'exp-3', description: 'Insurance premium', category: 'INSURANCE' as ExpenseCategory, date: new Date('2026-03-05') });
    const prisma = buildPrismaMock([exp1, exp2, exp3]);

    const result = await getExpenses(prisma, 'condo-1', {}, { page: 1, pageSize: 2 });
    assert(result.items.length === 2, `expected 2 items, got ${result.items.length}`);
    assert(result.total === 3, `expected total 3, got ${result.total}`);
    assert(result.page === 1, 'page should be 1');
    assert(result.pageSize === 2, 'pageSize should be 2');
  });

  await test('getExpenses filters by category', async () => {
    const exp1 = makeExpense({ id: 'exp-1', category: 'MAINTENANCE' as ExpenseCategory });
    const exp2 = makeExpense({ id: 'exp-2', category: 'CLEANING' as ExpenseCategory });
    const prisma = buildPrismaMock([exp1, exp2]);

    const result = await getExpenses(prisma, 'condo-1', { category: 'MAINTENANCE' as ExpenseCategory });
    assert(result.items.length === 1, `expected 1 item, got ${result.items.length}`);
    assert(result.items[0]!.category === 'MAINTENANCE', 'should be MAINTENANCE');
  });

  await test('getExpenses filters by date range', async () => {
    const exp1 = makeExpense({ id: 'exp-1', date: new Date('2026-03-15') });
    const exp2 = makeExpense({ id: 'exp-2', date: new Date('2026-02-10') });
    const exp3 = makeExpense({ id: 'exp-3', date: new Date('2026-04-05') });
    const prisma = buildPrismaMock([exp1, exp2, exp3]);

    const result = await getExpenses(prisma, 'condo-1', {
      dateFrom: new Date('2026-03-01'),
      dateTo: new Date('2026-03-31'),
    });
    assert(result.items.length === 1, `expected 1 item, got ${result.items.length}`);
    assert(result.items[0]!.id === 'exp-1', 'should be exp-1');
  });

  await test('getExpenses filters by supplier', async () => {
    const exp1 = makeExpense({ id: 'exp-1', supplier: 'ABC Plumbing' });
    const exp2 = makeExpense({ id: 'exp-2', supplier: 'XYZ Electric' });
    const prisma = buildPrismaMock([exp1, exp2]);

    const result = await getExpenses(prisma, 'condo-1', { supplier: 'ABC Plumbing' });
    assert(result.items.length === 1, `expected 1 item, got ${result.items.length}`);
    assert(result.items[0]!.supplier === 'ABC Plumbing', 'should be ABC Plumbing');
  });

  await test('getExpenses search matches description and supplier (case-insensitive)', async () => {
    const exp1 = makeExpense({ id: 'exp-1', description: 'Plumbing repair', supplier: 'ABC' });
    const exp2 = makeExpense({ id: 'exp-2', description: 'Cleaning', supplier: 'XYZ Plumbing' });
    const exp3 = makeExpense({ id: 'exp-3', description: 'Insurance', supplier: 'InsureCo' });
    const prisma = buildPrismaMock([exp1, exp2, exp3]);

    const result = await getExpenses(prisma, 'condo-1', { search: 'plumbing' });
    assert(result.items.length === 2, `expected 2 items, got ${result.items.length}`);
  });

  await test('getExpenses excludes soft-deleted rows', async () => {
    const exp1 = makeExpense({ id: 'exp-1', deletedAt: null });
    const exp2 = makeExpense({ id: 'exp-2', deletedAt: new Date() });
    const prisma = buildPrismaMock([exp1, exp2]);

    const result = await getExpenses(prisma, 'condo-1');
    assert(result.items.length === 1, `expected 1 item, got ${result.items.length}`);
    assert(result.items[0]!.id === 'exp-1', 'should only return non-deleted');
  });

  await test('getExpenses combined filters', async () => {
    const exp1 = makeExpense({ id: 'exp-1', category: 'MAINTENANCE' as ExpenseCategory, date: new Date('2026-03-15'), supplier: 'ABC' });
    const exp2 = makeExpense({ id: 'exp-2', category: 'MAINTENANCE' as ExpenseCategory, date: new Date('2026-02-10'), supplier: 'ABC' });
    const exp3 = makeExpense({ id: 'exp-3', category: 'CLEANING' as ExpenseCategory, date: new Date('2026-03-20'), supplier: 'XYZ' });
    const prisma = buildPrismaMock([exp1, exp2, exp3]);

    const result = await getExpenses(prisma, 'condo-1', {
      category: 'MAINTENANCE' as ExpenseCategory,
      dateFrom: new Date('2026-03-01'),
      dateTo: new Date('2026-03-31'),
    });
    assert(result.items.length === 1, `expected 1 item, got ${result.items.length}`);
    assert(result.items[0]!.id === 'exp-1', 'should be exp-1');
  });

  // ── getExpenseById ──

  await test('getExpenseById returns expense with attachments', async () => {
    const exp = makeExpense({ id: 'exp-1' });
    const att = makeAttachment({ id: 'att-1', expenseId: 'exp-1' });
    const prisma = buildPrismaMock([exp], [att]);

    const result = await getExpenseById(prisma, 'exp-1');
    assert(result !== null, 'should find expense');
    assert(result!.id === 'exp-1', 'id should match');
    assert(result!.attachments.length === 1, 'should have 1 attachment');
    assert(result!.registeredBy.email === 'admin@test.com', 'should include registeredBy');
  });

  await test('getExpenseById returns null for soft-deleted', async () => {
    const exp = makeExpense({ id: 'exp-1', deletedAt: new Date() });
    const prisma = buildPrismaMock([exp]);

    const result = await getExpenseById(prisma, 'exp-1');
    assert(result === null, 'should return null for soft-deleted');
  });

  await test('getExpenseById returns null for non-existent', async () => {
    const prisma = buildPrismaMock();
    const result = await getExpenseById(prisma, 'does-not-exist');
    assert(result === null, 'should return null');
  });

  // ── softDeleteExpense ──

  await test('softDeleteExpense sets deletedAt', async () => {
    const exp = makeExpense({ id: 'exp-1' });
    const prisma = buildPrismaMock([exp]);

    await softDeleteExpense(prisma, 'exp-1');
    const expenses = prisma._expenses();
    assert(expenses[0]!.deletedAt !== null, 'deletedAt should be set');
  });

  await test('softDeleteExpense hides from listings', async () => {
    const exp = makeExpense({ id: 'exp-1' });
    const prisma = buildPrismaMock([exp]);

    await softDeleteExpense(prisma, 'exp-1');
    const result = await getExpenses(prisma, 'condo-1');
    assert(result.items.length === 0, 'soft-deleted should not appear in listings');
  });

  await test('softDeleteExpense throws for non-existent', async () => {
    const prisma = buildPrismaMock();
    let threw = false;
    try {
      await softDeleteExpense(prisma, 'does-not-exist');
    } catch {
      threw = true;
    }
    assert(threw, 'should throw for non-existent expense');
  });

  await test('softDeleteExpense throws for already-deleted', async () => {
    const exp = makeExpense({ id: 'exp-1', deletedAt: new Date() });
    const prisma = buildPrismaMock([exp]);
    let threw = false;
    try {
      await softDeleteExpense(prisma, 'exp-1');
    } catch {
      threw = true;
    }
    assert(threw, 'should throw for already-deleted expense');
  });

  // ── getExpenseStats ──

  await test('getExpenseStats returns monthly and yearly totals', async () => {
    const exp1 = makeExpense({ id: 'exp-1', amount: new Prisma.Decimal('350.00'), date: new Date('2026-03-15'), category: 'MAINTENANCE' as ExpenseCategory });
    const exp2 = makeExpense({ id: 'exp-2', amount: new Prisma.Decimal('200.00'), date: new Date('2026-03-20'), category: 'CLEANING' as ExpenseCategory });
    const exp3 = makeExpense({ id: 'exp-3', amount: new Prisma.Decimal('100.00'), date: new Date('2026-01-10'), category: 'MAINTENANCE' as ExpenseCategory });
    const prisma = buildPrismaMock([exp1, exp2, exp3]);

    const stats = await getExpenseStats(prisma, 'condo-1', { month: 3, year: 2026 });
    assert(stats.thisMonth.total.equals(new Prisma.Decimal('550.00')), `expected month total 550, got ${stats.thisMonth.total}`);
    assert(stats.thisMonth.count === 2, `expected month count 2, got ${stats.thisMonth.count}`);
    assert(stats.thisYear.total.equals(new Prisma.Decimal('650.00')), `expected year total 650, got ${stats.thisYear.total}`);
    assert(stats.thisYear.count === 3, `expected year count 3, got ${stats.thisYear.count}`);
  });

  await test('getExpenseStats top category with correct percentage', async () => {
    const exp1 = makeExpense({ id: 'exp-1', amount: new Prisma.Decimal('600.00'), date: new Date('2026-03-15'), category: 'MAINTENANCE' as ExpenseCategory });
    const exp2 = makeExpense({ id: 'exp-2', amount: new Prisma.Decimal('400.00'), date: new Date('2026-03-20'), category: 'CLEANING' as ExpenseCategory });
    const prisma = buildPrismaMock([exp1, exp2]);

    const stats = await getExpenseStats(prisma, 'condo-1', { year: 2026 });
    assert(stats.topCategory !== null, 'should have top category');
    assert(stats.topCategory!.category === 'MAINTENANCE', `expected MAINTENANCE, got ${stats.topCategory!.category}`);
    assert(stats.topCategory!.percentage === 60, `expected 60%, got ${stats.topCategory!.percentage}%`);
  });

  await test('getExpenseStats handles zero-expense case', async () => {
    const prisma = buildPrismaMock();
    const stats = await getExpenseStats(prisma, 'condo-1', { year: 2026 });
    assert(stats.thisMonth.count === 0, 'month count should be 0');
    assert(stats.thisYear.count === 0, 'year count should be 0');
    assert(stats.topCategory === null, 'topCategory should be null');
  });

  await test('getExpenseStats excludes soft-deleted', async () => {
    const exp1 = makeExpense({ id: 'exp-1', amount: new Prisma.Decimal('350.00'), date: new Date('2026-03-15') });
    const exp2 = makeExpense({ id: 'exp-2', amount: new Prisma.Decimal('200.00'), date: new Date('2026-03-20'), deletedAt: new Date() });
    const prisma = buildPrismaMock([exp1, exp2]);

    const stats = await getExpenseStats(prisma, 'condo-1', { month: 3, year: 2026 });
    assert(stats.thisMonth.count === 1, `expected 1, got ${stats.thisMonth.count}`);
    assert(stats.thisMonth.total.equals(new Prisma.Decimal('350.00')), 'deleted expense should be excluded');
  });

  // ── listSuppliers ──

  await test('listSuppliers returns distinct sorted list', async () => {
    const exp1 = makeExpense({ id: 'exp-1', supplier: 'XYZ Electric' });
    const exp2 = makeExpense({ id: 'exp-2', supplier: 'ABC Plumbing' });
    const exp3 = makeExpense({ id: 'exp-3', supplier: 'XYZ Electric' }); // duplicate
    const exp4 = makeExpense({ id: 'exp-4', supplier: null }); // null excluded
    const prisma = buildPrismaMock([exp1, exp2, exp3, exp4]);

    const suppliers = await listSuppliers(prisma, 'condo-1');
    assert(suppliers.length === 2, `expected 2 suppliers, got ${suppliers.length}`);
    assert(suppliers[0] === 'ABC Plumbing', `first should be ABC, got ${suppliers[0]}`);
    assert(suppliers[1] === 'XYZ Electric', `second should be XYZ, got ${suppliers[1]}`);
  });

  await test('listSuppliers excludes soft-deleted', async () => {
    const exp1 = makeExpense({ id: 'exp-1', supplier: 'ABC' });
    const exp2 = makeExpense({ id: 'exp-2', supplier: 'XYZ', deletedAt: new Date() });
    const prisma = buildPrismaMock([exp1, exp2]);

    const suppliers = await listSuppliers(prisma, 'condo-1');
    assert(suppliers.length === 1, `expected 1 supplier, got ${suppliers.length}`);
    assert(suppliers[0] === 'ABC', 'should only have ABC');
  });

  // ── Summary ───────────────────────────────────────────────────────────────

  console.log(`\n${'─'.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unexpected test runner error:', err);
  process.exit(1);
});
