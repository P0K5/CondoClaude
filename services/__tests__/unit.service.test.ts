/**
 * Unit tests for services/unit.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/unit.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma, UserRole } from "@prisma/client";
import {
  getUnits,
  getUnitById,
  createUnit,
  updateUnit,
  deactivateUnit,
  getPermilageTotal,
  assignOwner,
  changeOwner,
  serializeUnit,
  type SerializedUnit,
  type UnitWithOwner,
} from "../unit.service";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Minimal in-memory mock types
// ---------------------------------------------------------------------------

type MockUnit = {
  id: string;
  condominiumId: string;
  identifier: string;
  type: string;
  floor: string | null;
  permilage: number;
  area: number | null;
  currentOwnerId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MockOwnerHistory = {
  id: string;
  unitId: string;
  previousOwnerId: string | null;
  newOwnerId: string | null;
  changedAt: Date;
  changedBy: string;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

function makeUnit(overrides: Partial<MockUnit> = {}): MockUnit {
  return {
    id: "unit-1",
    condominiumId: "condo-1",
    identifier: "A1",
    type: "APARTMENT",
    floor: "1",
    permilage: 100.0,
    area: 80.0,
    currentOwnerId: null,
    isActive: true,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

/**
 * Build a real `User` as returned by the `currentOwner`/`tenants` relations
 * on `UnitWithOwner`, for tests that exercise those nested relations.
 */
function makeUser(
  overrides: Partial<UnitWithOwner["tenants"][number]> = {},
): UnitWithOwner["tenants"][number] {
  return {
    id: "owner-1",
    condominiumId: "condo-1",
    email: "owner@example.com",
    emailVerified: null,
    name: "Owner One",
    phone: null,
    nif: null,
    role: UserRole.OWNER,
    locale: "pt",
    isActive: true,
    lastLoginAt: null,
    invitedAt: null,
    invitedBy: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    tenantUnitId: null,
    overdueReminderOptOut: false,
    ...overrides,
  };
}

/**
 * Build a real `UnitWithOwner` (the type `serializeUnit` accepts) with real
 * `Prisma.Decimal` instances for `permilage`/`area`, so serializer tests
 * exercise the actual Decimal → number conversion path without casting
 * around the type. `currentOwner`/`tenants` default to empty so most tests
 * can ignore the owner relation; pass real `makeUser()` fixtures to exercise
 * it (see "serializeUnit preserves nested currentOwner and tenants").
 */
function makeUnitWithOwner(
  overrides: Partial<Omit<UnitWithOwner, "permilage" | "area">> & {
    permilage?: number;
    area?: number | null;
  } = {},
): UnitWithOwner {
  const { permilage = 100, area = 80, ...rest } = overrides;
  return {
    id: "unit-1",
    condominiumId: "condo-1",
    identifier: "A1",
    type: "APARTMENT",
    floor: "1",
    currentOwnerId: null,
    currentOwner: null,
    tenants: [],
    isActive: true,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...rest,
    permilage: new Prisma.Decimal(permilage),
    area: area === null ? null : new Prisma.Decimal(area),
  };
}

// ---------------------------------------------------------------------------
// In-memory Prisma mock
// ---------------------------------------------------------------------------

function buildPrismaMock(
  initialUnits: MockUnit[] = [],
  initialHistory: MockOwnerHistory[] = [],
) {
  const units = [...initialUnits];
  const history = [...initialHistory];

  // Matches a subset of Prisma WhereInput operators
  function matchesWhere(
    record: Record<string, unknown>,
    where: Record<string, unknown>,
  ): boolean {
    for (const [key, val] of Object.entries(where)) {
      if (key === "OR") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.some((c) => matchesWhere(record, c))) return false;
        continue;
      }
      if (key === "AND") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.every((c) => matchesWhere(record, c))) return false;
        continue;
      }
      if (key === "NOT") {
        const clause = val as Record<string, unknown>;
        if (matchesWhere(record, clause)) return false;
        continue;
      }
      // Nested operator { contains: ..., mode: 'insensitive' } or { equals: ... }
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        const ops = val as Record<string, unknown>;
        const fieldVal = String(record[key] ?? "");
        if ("equals" in ops) {
          const eq = String(ops["equals"]);
          const ci = ops["mode"] === "insensitive";
          if (
            ci ? fieldVal.toLowerCase() !== eq.toLowerCase() : fieldVal !== eq
          )
            return false;
          continue;
        }
        if ("contains" in ops) {
          const needle = String(ops["contains"]);
          const ci = ops["mode"] === "insensitive";
          const hay = ci ? fieldVal.toLowerCase() : fieldVal;
          const n = ci ? needle.toLowerCase() : needle;
          if (!hay.includes(n)) return false;
          continue;
        }
      }
      // Primitive equality
      if (record[key] !== val) return false;
    }
    return true;
  }

  const unitDelegate = {
    findMany: async ({
      where = {},
      select: _sel,
      include: _inc,
      orderBy: _ob,
      skip = 0,
      take = 20,
    }: Record<string, unknown> = {}) => {
      return units
        .filter((u) =>
          matchesWhere(
            u as unknown as Record<string, unknown>,
            where as Record<string, unknown>,
          ),
        )
        .slice(skip as number, (skip as number) + (take as number))
        .map((u) => ({
          ...u,
          permilage: u.permilage,
          currentOwner: null,
          tenants: [],
        }));
    },
    count: async ({ where = {} }: Record<string, unknown> = {}) => {
      return units.filter((u) =>
        matchesWhere(
          u as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      ).length;
    },
    findUnique: async ({ where, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = units.find((u) => u.id === w["id"]);
      if (!found) return null;
      return { ...found, currentOwner: null, tenants: [] };
    },
    findFirst: async ({ where = {} }: Record<string, unknown>) => {
      const found = units.find((u) =>
        matchesWhere(
          u as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      );
      return found ? { ...found, currentOwner: null, tenants: [] } : null;
    },
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = units.find((u) => u.id === w["id"]);
      if (!found) throw new Error(`Unit not found: ${JSON.stringify(w)}`);
      return { ...found, currentOwner: null, tenants: [] };
    },
    create: async ({ data, include: _inc }: Record<string, unknown>) => {
      const d = data as Partial<MockUnit>;
      // Decimal values come in as Prisma.Decimal objects — coerce to number
      const permilage =
        typeof d.permilage === "object" && d.permilage !== null
          ? Number(String(d.permilage))
          : (d.permilage ?? 0);
      const area =
        d.area != null
          ? typeof d.area === "object"
            ? Number(String(d.area))
            : d.area
          : null;
      const unit: MockUnit = {
        id: d.id ?? `unit-${Date.now()}-${Math.random()}`,
        condominiumId: d.condominiumId ?? "",
        identifier: d.identifier ?? "",
        type: d.type ?? "APARTMENT",
        floor: d.floor ?? null,
        permilage,
        area,
        currentOwnerId: d.currentOwnerId ?? null,
        isActive: d.isActive ?? true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      units.push(unit);
      return { ...unit, currentOwner: null, tenants: [] };
    },
    update: async ({ where, data, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = units.findIndex((u) => u.id === w["id"]);
      if (idx === -1) throw new Error(`Unit not found: ${w["id"]}`);
      const d = data as Record<string, unknown>;
      const updated = { ...units[idx]! } as MockUnit;
      if (d["identifier"] !== undefined)
        updated.identifier = d["identifier"] as string;
      if (d["type"] !== undefined) updated.type = d["type"] as string;
      if (d["floor"] !== undefined) updated.floor = d["floor"] as string | null;
      if (d["permilage"] !== undefined) {
        updated.permilage =
          typeof d["permilage"] === "object" && d["permilage"] !== null
            ? Number(String(d["permilage"]))
            : (d["permilage"] as number);
      }
      if (d["area"] !== undefined) {
        updated.area =
          d["area"] != null
            ? typeof d["area"] === "object"
              ? Number(String(d["area"]))
              : (d["area"] as number)
            : null;
      }
      if (d["currentOwnerId"] !== undefined)
        updated.currentOwnerId = d["currentOwnerId"] as string | null;
      if (d["isActive"] !== undefined)
        updated.isActive = d["isActive"] as boolean;
      updated.updatedAt = new Date();
      units[idx] = updated;
      return { ...updated, currentOwner: null, tenants: [] };
    },
  };

  const unitOwnerHistoryDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Partial<MockOwnerHistory>;
      const entry: MockOwnerHistory = {
        id: `hist-${Date.now()}-${Math.random()}`,
        unitId: d.unitId ?? "",
        previousOwnerId: d.previousOwnerId ?? null,
        newOwnerId: d.newOwnerId ?? null,
        changedAt: new Date(),
        changedBy: d.changedBy ?? "",
      };
      history.push(entry);
      return entry;
    },
    findMany: async ({ where = {} }: Record<string, unknown> = {}) => {
      return history.filter((h) =>
        matchesWhere(
          h as unknown as Record<string, unknown>,
          where as Record<string, unknown>,
        ),
      );
    },
  };

  // Expose history array for test assertions
  const mock = {
    unit: unitDelegate,
    unitOwnerHistory: unitOwnerHistoryDelegate,
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    _history: () => history,
  };

  return mock as unknown as PrismaClient & {
    _history: () => MockOwnerHistory[];
  };
}

// ---------------------------------------------------------------------------
// Test runner (minimal — matches user.service.test.ts pattern)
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning unit.service tests…\n");

  // ── createUnit ────────────────────────────────────────────────────────────

  await test("createUnit creates a unit with valid data", async () => {
    const prisma = buildPrismaMock();
    const unit = await createUnit(prisma, {
      condominiumId: "condo-1",
      identifier: "A1",
      type: "APARTMENT",
      permilage: 100.5,
    });
    assert(unit.identifier === "A1", "identifier should match");
    assert(unit.isActive === true, "unit should be active by default");
  });

  await test("createUnit fails with duplicate identifier (case-insensitive)", async () => {
    const existing = makeUnit({ condominiumId: "condo-1", identifier: "A1" });
    const prisma = buildPrismaMock([existing]);
    let threw = false;
    try {
      await createUnit(prisma, {
        condominiumId: "condo-1",
        identifier: "a1", // lowercase duplicate
        type: "APARTMENT",
        permilage: 50,
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw on duplicate identifier");
  });

  await test("createUnit allows same identifier in different condominium", async () => {
    const existing = makeUnit({ condominiumId: "condo-1", identifier: "A1" });
    const prisma = buildPrismaMock([existing]);
    // Should NOT throw — different condominiumId
    const unit = await createUnit(prisma, {
      condominiumId: "condo-2",
      identifier: "A1",
      type: "APARTMENT",
      permilage: 50,
    });
    assert(
      unit.identifier === "A1",
      "unit should be created for different condo",
    );
  });

  // ── updateUnit ────────────────────────────────────────────────────────────

  await test("updateUnit updates permilage correctly", async () => {
    const existing = makeUnit({ id: "unit-1", permilage: 100 });
    const prisma = buildPrismaMock([existing]);
    const updated = await updateUnit(prisma, "unit-1", { permilage: 150.5 });
    assert(
      Number(updated.permilage) === 150.5,
      `expected permilage 150.5, got ${updated.permilage}`,
    );
  });

  await test("updateUnit updates floor and type", async () => {
    const existing = makeUnit({ id: "unit-1", floor: "1", type: "APARTMENT" });
    const prisma = buildPrismaMock([existing]);
    const updated = await updateUnit(prisma, "unit-1", {
      floor: "3",
      type: "SHOP",
    });
    assert(updated.floor === "3", "floor should be updated");
    assert(updated.type === "SHOP", "type should be updated");
  });

  // ── deactivateUnit ────────────────────────────────────────────────────────

  await test("deactivateUnit sets isActive to false", async () => {
    const existing = makeUnit({ id: "unit-1", isActive: true });
    const prisma = buildPrismaMock([existing]);
    const result = await deactivateUnit(prisma, "unit-1");
    assert(
      result.isActive === false,
      "unit should be inactive after deactivation",
    );
  });

  await test("deactivateUnit does not delete the unit", async () => {
    const existing = makeUnit({ id: "unit-1", isActive: true });
    const prisma = buildPrismaMock([existing]);
    await deactivateUnit(prisma, "unit-1");
    // Unit is still retrievable
    const found = await getUnitById(prisma, "unit-1");
    assert(found !== null, "unit should still exist after deactivation");
    assert(found!.isActive === false, "isActive should be false");
  });

  // ── assignOwner ───────────────────────────────────────────────────────────

  await test("assignOwner sets currentOwnerId", async () => {
    const existing = makeUnit({ id: "unit-1", currentOwnerId: null });
    const prisma = buildPrismaMock([existing]);
    const result = await assignOwner(prisma, "unit-1", "owner-1", "admin-1");
    assert(result.currentOwnerId === "owner-1", "currentOwnerId should be set");
  });

  await test("assignOwner creates a history record with null previousOwnerId", async () => {
    const existing = makeUnit({ id: "unit-1", currentOwnerId: null });
    const prisma = buildPrismaMock([existing]);
    await assignOwner(prisma, "unit-1", "owner-1", "admin-1");
    const historyEntries = (
      prisma as ReturnType<typeof buildPrismaMock>
    )._history();
    assert(
      historyEntries.length === 1,
      `expected 1 history record, got ${historyEntries.length}`,
    );
    assert(
      historyEntries[0]!.previousOwnerId === null,
      "previousOwnerId should be null for first assignment",
    );
    assert(
      historyEntries[0]!.newOwnerId === "owner-1",
      "newOwnerId should match",
    );
    assert(
      historyEntries[0]!.changedBy === "admin-1",
      "changedBy should match",
    );
  });

  await test("assignOwner throws when unit already has an owner", async () => {
    const existing = makeUnit({
      id: "unit-1",
      currentOwnerId: "owner-already",
    });
    const prisma = buildPrismaMock([existing]);
    let threw = false;
    try {
      await assignOwner(prisma, "unit-1", "owner-new", "admin-1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when unit already has an owner");
  });

  // ── changeOwner ───────────────────────────────────────────────────────────

  await test("changeOwner updates currentOwnerId to new owner", async () => {
    const existing = makeUnit({ id: "unit-1", currentOwnerId: "owner-1" });
    const prisma = buildPrismaMock([existing]);
    const result = await changeOwner(prisma, "unit-1", "owner-2", "admin-1");
    assert(
      result.currentOwnerId === "owner-2",
      "currentOwnerId should point to new owner",
    );
  });

  await test("changeOwner records history with previous and new owner", async () => {
    const existing = makeUnit({ id: "unit-1", currentOwnerId: "owner-1" });
    const prisma = buildPrismaMock([existing]);
    await changeOwner(prisma, "unit-1", "owner-2", "admin-1");
    const historyEntries = (
      prisma as ReturnType<typeof buildPrismaMock>
    )._history();
    assert(
      historyEntries.length === 1,
      `expected 1 history record, got ${historyEntries.length}`,
    );
    assert(
      historyEntries[0]!.previousOwnerId === "owner-1",
      "previousOwnerId should be old owner",
    );
    assert(
      historyEntries[0]!.newOwnerId === "owner-2",
      "newOwnerId should be new owner",
    );
  });

  await test("changeOwner throws when unit has no current owner", async () => {
    const existing = makeUnit({ id: "unit-1", currentOwnerId: null });
    const prisma = buildPrismaMock([existing]);
    let threw = false;
    try {
      await changeOwner(prisma, "unit-1", "owner-1", "admin-1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when unit has no current owner");
  });

  // ── getPermilageTotal ─────────────────────────────────────────────────────

  await test("getPermilageTotal sums permilage of active units only", async () => {
    const u1 = makeUnit({
      id: "u1",
      condominiumId: "condo-1",
      identifier: "A1",
      permilage: 100.5,
      isActive: true,
    });
    const u2 = makeUnit({
      id: "u2",
      condominiumId: "condo-1",
      identifier: "A2",
      permilage: 200.25,
      isActive: true,
    });
    const u3 = makeUnit({
      id: "u3",
      condominiumId: "condo-1",
      identifier: "A3",
      permilage: 50.0,
      isActive: false,
    });
    const prisma = buildPrismaMock([u1, u2, u3]);
    const result = await getPermilageTotal(prisma, "condo-1");
    // Only active units: 100.5 + 200.25 = 300.75
    assert(
      Math.abs(result.total - 300.75) < 0.001,
      `expected total ~300.75, got ${result.total}`,
    );
    assert(
      result.breakdown.length === 2,
      `expected 2 items in breakdown, got ${result.breakdown.length}`,
    );
  });

  await test("getPermilageTotal returns 0 and empty breakdown for no active units", async () => {
    const prisma = buildPrismaMock();
    const result = await getPermilageTotal(prisma, "condo-1");
    assert(result.total === 0, "total should be 0 when no active units");
    assert(result.breakdown.length === 0, "breakdown should be empty");
  });

  // ── getUnits (filters + pagination) ──────────────────────────────────────

  await test("getUnits returns all units in condominium", async () => {
    const u1 = makeUnit({
      id: "u1",
      condominiumId: "condo-1",
      identifier: "A1",
    });
    const u2 = makeUnit({
      id: "u2",
      condominiumId: "condo-1",
      identifier: "A2",
    });
    const u3 = makeUnit({
      id: "u3",
      condominiumId: "condo-2",
      identifier: "B1",
    });
    const prisma = buildPrismaMock([u1, u2, u3]);
    const result = await getUnits(prisma, "condo-1");
    assert(
      result.total === 2,
      `expected 2 units for condo-1, got ${result.total}`,
    );
  });

  await test("getUnits filters by type", async () => {
    const apt = makeUnit({
      id: "u1",
      condominiumId: "condo-1",
      identifier: "A1",
      type: "APARTMENT",
    });
    const garage = makeUnit({
      id: "u2",
      condominiumId: "condo-1",
      identifier: "G1",
      type: "GARAGE",
    });
    const prisma = buildPrismaMock([apt, garage]);
    const result = await getUnits(prisma, "condo-1", { type: "GARAGE" });
    assert(result.total === 1, `expected 1 garage, got ${result.total}`);
    assert(
      result.units[0]!.type === "GARAGE",
      "returned unit should be GARAGE",
    );
  });

  await test("getUnits filters by isActive", async () => {
    const active = makeUnit({
      id: "u1",
      condominiumId: "condo-1",
      identifier: "A1",
      isActive: true,
    });
    const inactive = makeUnit({
      id: "u2",
      condominiumId: "condo-1",
      identifier: "A2",
      isActive: false,
    });
    const prisma = buildPrismaMock([active, inactive]);
    const result = await getUnits(prisma, "condo-1", { isActive: true });
    assert(result.total === 1, `expected 1 active unit, got ${result.total}`);
  });

  await test("getUnits filters by search term (identifier)", async () => {
    const u1 = makeUnit({
      id: "u1",
      condominiumId: "condo-1",
      identifier: "A101",
    });
    const u2 = makeUnit({
      id: "u2",
      condominiumId: "condo-1",
      identifier: "B202",
    });
    const prisma = buildPrismaMock([u1, u2]);
    const result = await getUnits(prisma, "condo-1", { search: "A1" });
    assert(result.total === 1, `expected 1 search result, got ${result.total}`);
    assert(
      result.units[0]!.identifier === "A101",
      "should return matching unit",
    );
  });

  await test("getUnits paginates results", async () => {
    const units = Array.from({ length: 25 }, (_, i) =>
      makeUnit({ id: `u${i}`, condominiumId: "condo-1", identifier: `U${i}` }),
    );
    const prisma = buildPrismaMock(units);
    const page1 = await getUnits(
      prisma,
      "condo-1",
      {},
      { page: 1, pageSize: 10 },
    );
    const page2 = await getUnits(
      prisma,
      "condo-1",
      {},
      { page: 2, pageSize: 10 },
    );
    const page3 = await getUnits(
      prisma,
      "condo-1",
      {},
      { page: 3, pageSize: 10 },
    );
    assert(
      page1.units.length === 10,
      `page1 should have 10 units, got ${page1.units.length}`,
    );
    assert(
      page2.units.length === 10,
      `page2 should have 10 units, got ${page2.units.length}`,
    );
    assert(
      page3.units.length === 5,
      `page3 should have 5 units, got ${page3.units.length}`,
    );
    assert(
      page1.totalPages === 3,
      `expected 3 total pages, got ${page1.totalPages}`,
    );
    assert(page1.total === 25, `total should be 25, got ${page1.total}`);
  });

  // ── getUnitById ───────────────────────────────────────────────────────────

  await test("getUnitById returns unit for known id", async () => {
    const unit = makeUnit({ id: "unit-1" });
    const prisma = buildPrismaMock([unit]);
    const result = await getUnitById(prisma, "unit-1");
    assert(result !== null, "should return a unit");
    assert(result!.id === "unit-1", "should return correct unit");
  });

  await test("getUnitById returns null for unknown id", async () => {
    const prisma = buildPrismaMock();
    const result = await getUnitById(prisma, "does-not-exist");
    assert(result === null, "should return null for unknown id");
  });

  // ── serializeUnit (Decimal → number conversion) ──────────────────────────

  await test("serializeUnit converts permilage Decimal to number", async () => {
    const unit = makeUnitWithOwner({ permilage: 100.5 });
    const serialized = serializeUnit(unit);
    assert(
      typeof serialized.permilage === "number",
      "permilage should be a number",
    );
    assert(
      serialized.permilage === 100.5,
      `expected permilage 100.5, got ${serialized.permilage}`,
    );
  });

  await test("serializeUnit converts area Decimal to number", async () => {
    const unit = makeUnitWithOwner({ area: 80.25 });
    const serialized = serializeUnit(unit);
    assert(typeof serialized.area === "number", "area should be a number");
    assert(
      serialized.area === 80.25,
      `expected area 80.25, got ${serialized.area}`,
    );
  });

  await test("serializeUnit preserves null area as null", async () => {
    const unit = makeUnitWithOwner({ area: null });
    const serialized = serializeUnit(unit);
    assert(serialized.area === null, "null area should remain null");
  });

  await test("serializeUnit preserves all non-Decimal fields", async () => {
    const unit = makeUnitWithOwner({
      id: "unit-123",
      identifier: "A1",
      type: "APARTMENT",
      floor: "2",
      isActive: true,
      currentOwnerId: "owner-1",
      permilage: 100,
    });
    const serialized = serializeUnit(unit);
    assert(serialized.id === "unit-123", "id should be preserved");
    assert(serialized.identifier === "A1", "identifier should be preserved");
    assert(serialized.type === "APARTMENT", "type should be preserved");
    assert(serialized.floor === "2", "floor should be preserved");
    assert(serialized.isActive === true, "isActive should be preserved");
    assert(
      serialized.currentOwnerId === "owner-1",
      "currentOwnerId should be preserved",
    );
  });

  await test("serializeUnit preserves nested currentOwner and tenants", async () => {
    const owner = makeUser({ id: "owner-1", name: "Owner One" });
    const tenant = makeUser({
      id: "tenant-1",
      name: "Tenant One",
      role: UserRole.TENANT,
    });
    const unit = makeUnitWithOwner({
      currentOwnerId: owner.id,
      currentOwner: owner,
      tenants: [tenant],
    });

    const serialized = serializeUnit(unit);

    assert(
      serialized.currentOwner !== null,
      "currentOwner should be preserved",
    );
    assert(
      serialized.currentOwner.id === "owner-1",
      `expected currentOwner.id owner-1, got ${serialized.currentOwner.id}`,
    );
    assert(
      serialized.tenants.length === 1,
      `expected 1 tenant, got ${serialized.tenants.length}`,
    );
    const firstTenant = serialized.tenants[0];
    assert(firstTenant !== undefined, "serialized.tenants[0] should exist");
    assert(
      firstTenant.id === "tenant-1",
      `expected tenant.id tenant-1, got ${firstTenant.id}`,
    );
  });

  // ── Summary ───────────────────────────────────────────────────────────────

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
