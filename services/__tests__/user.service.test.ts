/**
 * Unit tests for services/user.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation
 * (vitest / jest are not yet in package.json). They are written so they can
 * be executed with `npx tsx services/__tests__/user.service.test.ts` and also
 * drop straight in once a test runner is added.
 *
 * Each test function returns `true` on pass, throws on failure.
 */

import {
  getUsers,
  getUserById,
  inviteUser,
  updateUser,
  deactivateUser,
  changeRole,
  getUserUnits,
  getUserStatus,
  validateNif,
} from "../user.service";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Minimal in-memory Prisma mock
// ---------------------------------------------------------------------------

type MockUser = {
  id: string;
  condominiumId: string;
  email: string;
  name: string;
  phone: string | null;
  nif: string | null;
  role: string;
  locale: string;
  isActive: boolean;
  invitedAt: Date | null;
  invitedBy: string | null;
  lastLoginAt: Date | null;
  tenantUnitId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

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

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

function makeUser(overrides: Partial<MockUser> = {}): MockUser {
  return {
    id: "user-1",
    condominiumId: "condo-1",
    email: "alice@example.com",
    name: "Alice",
    phone: null,
    nif: null,
    role: "OWNER",
    locale: "pt",
    isActive: true,
    invitedAt: null,
    invitedBy: null,
    lastLoginAt: null,
    tenantUnitId: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makeUnit(overrides: Partial<MockUnit> = {}): MockUnit {
  return {
    id: "unit-1",
    condominiumId: "condo-1",
    identifier: "A1",
    type: "APARTMENT",
    floor: "1",
    permilage: 100,
    area: 80,
    currentOwnerId: null,
    isActive: true,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

/**
 * Build a minimal Prisma mock backed by an in-memory users array.
 * Supports only the operations used by the service.
 */
function buildPrismaMock(
  initialUsers: MockUser[] = [],
  initialUnits: MockUnit[] = [],
) {
  const users = [...initialUsers];
  const units = [...initialUnits];

  // Match against a subset of Prisma WhereInput
  function matchesWhere(
    user: MockUser,
    where: Record<string, unknown>,
  ): boolean {
    for (const [key, val] of Object.entries(where)) {
      if (key === "OR") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.some((c) => matchesWhere(user, c))) return false;
        continue;
      }
      if (key === "AND") {
        const clauses = val as Record<string, unknown>[];
        if (!clauses.every((c) => matchesWhere(user, c))) return false;
        continue;
      }
      // Nested operator like { contains: ..., mode: 'insensitive' }
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        const ops = val as Record<string, unknown>;
        const fieldVal = String((user as Record<string, unknown>)[key] ?? "");
        if ("equals" in ops) {
          const eq = String(ops["equals"]);
          const caseInsensitive = ops["mode"] === "insensitive";
          if (
            caseInsensitive
              ? fieldVal.toLowerCase() !== eq.toLowerCase()
              : fieldVal !== eq
          ) {
            return false;
          }
          continue;
        }
        if ("contains" in ops) {
          const needle = String(ops["contains"]);
          const caseInsensitive = ops["mode"] === "insensitive";
          const haystack = caseInsensitive ? fieldVal.toLowerCase() : fieldVal;
          const needleFinal = caseInsensitive ? needle.toLowerCase() : needle;
          if (!haystack.includes(needleFinal)) return false;
          continue;
        }
      }
      // Primitive equality
      if ((user as Record<string, unknown>)[key] !== val) return false;
    }
    return true;
  }

  const userDelegate = {
    findMany: async ({
      where = {},
      include: _inc,
      orderBy: _ob,
      skip = 0,
      take = 20,
    }: Record<string, unknown> = {}) => {
      return users
        .filter((u) => matchesWhere(u, where as Record<string, unknown>))
        .slice(skip as number, (skip as number) + (take as number))
        .map((u) => ({ ...u, ownedUnits: [], tenantUnit: null }));
    },
    count: async ({ where = {} }: Record<string, unknown> = {}) => {
      return users.filter((u) =>
        matchesWhere(u, where as Record<string, unknown>),
      ).length;
    },
    findUnique: async ({ where, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = users.find(
        (u) => u.id === w["id"] || u.email === w["email"],
      );
      if (!found) return null;
      return { ...found, ownedUnits: [], tenantUnit: null };
    },
    findFirst: async ({ where = {} }: Record<string, unknown>) => {
      const found = users.find((u) =>
        matchesWhere(u, where as Record<string, unknown>),
      );
      return found ? { ...found, ownedUnits: [], tenantUnit: null } : null;
    },
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = users.find((u) => u.id === w["id"]);
      if (!found) throw new Error(`User not found: ${JSON.stringify(w)}`);
      return { ...found, ownedUnits: [], tenantUnit: null };
    },
    create: async ({ data, include: _inc }: Record<string, unknown>) => {
      const d = data as Partial<MockUser>;
      const user: MockUser = {
        id: d.id ?? `user-${Date.now()}`,
        condominiumId: d.condominiumId ?? "",
        email: d.email ?? "",
        name: d.name ?? "",
        phone: d.phone ?? null,
        nif: d.nif ?? null,
        role: d.role ?? "OWNER",
        locale: d.locale ?? "pt",
        isActive: d.isActive ?? true,
        invitedAt: d.invitedAt ?? null,
        invitedBy: d.invitedBy ?? null,
        lastLoginAt: null,
        tenantUnitId: d.tenantUnitId ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      users.push(user);
      return { ...user, ownedUnits: [], tenantUnit: null };
    },
    update: async ({ where, data, include: _inc }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = users.findIndex((u) => u.id === w["id"]);
      if (idx === -1) throw new Error(`User not found: ${w["id"]}`);
      users[idx] = {
        ...users[idx]!,
        ...(data as Partial<MockUser>),
        updatedAt: new Date(),
      };
      return { ...users[idx]!, ownedUnits: [], tenantUnit: null };
    },
  };

  const unitDelegate = {
    findMany: async ({
      where = {},
      orderBy: _ob,
    }: Record<string, unknown> = {}) => {
      return units.filter((u) => {
        const w = where as Record<string, unknown>;
        return Object.entries(w).every(
          ([k, v]) => (u as Record<string, unknown>)[k] === v,
        );
      });
    },
  };

  return {
    user: userDelegate,
    unit: unitDelegate,
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
  } as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Test runner (minimal)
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
  console.log("\nRunning user.service tests…\n");

  // ── getUserStatus helper ──────────────────────────────────────────────────

  await test("getUserStatus returns Active when isActive=true", async () => {
    assert(
      getUserStatus({ isActive: true, invitedAt: null }) === "Active",
      "expected Active",
    );
  });

  await test("getUserStatus returns Invited when isActive=false and invitedAt set", async () => {
    assert(
      getUserStatus({ isActive: false, invitedAt: new Date() }) === "Invited",
      "expected Invited",
    );
  });

  await test("getUserStatus returns Deactivated when isActive=false and no invitedAt", async () => {
    assert(
      getUserStatus({ isActive: false, invitedAt: null }) === "Deactivated",
      "expected Deactivated",
    );
  });

  // ── validateNif ───────────────────────────────────────────────────────────

  await test("validateNif accepts 9-digit string", async () => {
    assert(validateNif("123456789"), "expected true for 9 digits");
  });

  await test("validateNif rejects 8-digit string", async () => {
    assert(!validateNif("12345678"), "expected false for 8 digits");
  });

  await test("validateNif rejects non-numeric string", async () => {
    assert(!validateNif("12345678A"), "expected false for non-numeric");
  });

  // ── inviteUser ────────────────────────────────────────────────────────────

  await test("inviteUser creates an inactive user record", async () => {
    const prisma = buildPrismaMock();
    const user = await inviteUser(prisma, {
      condominiumId: "condo-1",
      email: "bob@example.com",
      name: "Bob",
      invitedBy: "admin-1",
    });
    assert(!user.isActive, "user should be inactive");
    assert(user.invitedAt !== null, "invitedAt should be set");
    assert(user.invitedBy === "admin-1", "invitedBy should be set");
    assert(user.email === "bob@example.com", "email should match");
  });

  await test("inviteUser stores email in lower-case", async () => {
    const prisma = buildPrismaMock();
    const user = await inviteUser(prisma, {
      condominiumId: "condo-1",
      email: "BOB@EXAMPLE.COM",
      name: "Bob",
      invitedBy: "admin-1",
    });
    assert(user.email === "bob@example.com", "email should be lowercased");
  });

  await test("inviteUser fails when email already exists (case-insensitive)", async () => {
    const existing = makeUser({ email: "alice@example.com" });
    const prisma = buildPrismaMock([existing]);
    let threw = false;
    try {
      await inviteUser(prisma, {
        condominiumId: "condo-1",
        email: "ALICE@EXAMPLE.COM",
        name: "Alice 2",
        invitedBy: "admin-1",
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw on duplicate email");
  });

  await test("inviteUser fails when NIF is invalid", async () => {
    const prisma = buildPrismaMock();
    let threw = false;
    try {
      await inviteUser(prisma, {
        condominiumId: "condo-1",
        email: "newuser@example.com",
        name: "New",
        nif: "1234", // invalid — too short
        invitedBy: "admin-1",
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw on invalid NIF");
  });

  // ── updateUser ────────────────────────────────────────────────────────────

  await test("updateUser updates allowed fields", async () => {
    const existing = makeUser({ id: "user-1" });
    const prisma = buildPrismaMock([existing]);
    const updated = await updateUser(prisma, "user-1", {
      name: "Alice Updated",
      nif: "123456789",
    });
    assert(updated.name === "Alice Updated", "name should be updated");
    assert(updated.nif === "123456789", "nif should be updated");
  });

  await test("updateUser rejects invalid NIF format", async () => {
    const existing = makeUser({ id: "user-1" });
    const prisma = buildPrismaMock([existing]);
    let threw = false;
    try {
      await updateUser(prisma, "user-1", { nif: "ABCDEFGHI" });
    } catch {
      threw = true;
    }
    assert(threw, "should throw on invalid NIF");
  });

  // ── deactivateUser ────────────────────────────────────────────────────────

  await test("deactivateUser sets isActive to false", async () => {
    const existing = makeUser({ id: "user-1", role: "OWNER", isActive: true });
    const prisma = buildPrismaMock([existing]);
    const result = await deactivateUser(prisma, "user-1");
    assert(!result.isActive, "user should be inactive after deactivation");
  });

  await test("deactivateUser refuses when user is the last active ADMIN", async () => {
    const admin = makeUser({ id: "admin-1", role: "ADMIN", isActive: true });
    const prisma = buildPrismaMock([admin]);
    let threw = false;
    try {
      await deactivateUser(prisma, "admin-1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when deactivating last admin");
  });

  await test("deactivateUser allows deactivation when multiple admins exist", async () => {
    const admin1 = makeUser({ id: "admin-1", role: "ADMIN", isActive: true });
    const admin2 = makeUser({
      id: "admin-2",
      role: "ADMIN",
      isActive: true,
      email: "admin2@example.com",
    });
    const prisma = buildPrismaMock([admin1, admin2]);
    const result = await deactivateUser(prisma, "admin-1");
    assert(
      !result.isActive,
      "admin should be deactivated when another admin exists",
    );
  });

  // ── changeRole ────────────────────────────────────────────────────────────

  await test("changeRole updates user role", async () => {
    const existing = makeUser({ id: "user-1", role: "OWNER" });
    const prisma = buildPrismaMock([existing]);
    const result = await changeRole(prisma, "user-1", "TENANT");
    assert(result.role === "TENANT", "role should be updated to TENANT");
  });

  await test("changeRole prevents demoting the last active ADMIN", async () => {
    const admin = makeUser({ id: "admin-1", role: "ADMIN", isActive: true });
    const prisma = buildPrismaMock([admin]);
    let threw = false;
    try {
      await changeRole(prisma, "admin-1", "OWNER");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when demoting last admin");
  });

  await test("changeRole allows demoting ADMIN when another admin exists", async () => {
    const admin1 = makeUser({ id: "admin-1", role: "ADMIN", isActive: true });
    const admin2 = makeUser({
      id: "admin-2",
      role: "ADMIN",
      isActive: true,
      email: "admin2@example.com",
    });
    const prisma = buildPrismaMock([admin1, admin2]);
    const result = await changeRole(prisma, "admin-1", "OWNER");
    assert(
      result.role === "OWNER",
      "should update role when another admin exists",
    );
  });

  // ── getUsers (filters + pagination) ──────────────────────────────────────

  await test("getUsers returns all users in condominium", async () => {
    const u1 = makeUser({ id: "u1", condominiumId: "condo-1" });
    const u2 = makeUser({
      id: "u2",
      condominiumId: "condo-1",
      email: "bob@example.com",
      name: "Bob",
    });
    const u3 = makeUser({
      id: "u3",
      condominiumId: "condo-2",
      email: "carol@example.com",
      name: "Carol",
    });
    const prisma = buildPrismaMock([u1, u2, u3]);
    const result = await getUsers(prisma, "condo-1");
    assert(
      result.total === 2,
      `expected 2 users for condo-1, got ${result.total}`,
    );
  });

  await test("getUsers filters by role", async () => {
    const owner = makeUser({ id: "u1", role: "OWNER" });
    const admin = makeUser({
      id: "u2",
      role: "ADMIN",
      email: "admin@example.com",
      name: "Admin",
    });
    const prisma = buildPrismaMock([owner, admin]);
    const result = await getUsers(prisma, "condo-1", { role: "ADMIN" });
    assert(result.total === 1, `expected 1 admin, got ${result.total}`);
    assert(result.users[0]!.role === "ADMIN", "returned user should be ADMIN");
  });

  await test("getUsers filters by isActive", async () => {
    const active = makeUser({ id: "u1", isActive: true });
    const inactive = makeUser({
      id: "u2",
      isActive: false,
      email: "inactive@example.com",
      name: "Inactive",
    });
    const prisma = buildPrismaMock([active, inactive]);
    const result = await getUsers(prisma, "condo-1", { isActive: true });
    assert(result.total === 1, `expected 1 active user, got ${result.total}`);
  });

  await test("getUsers filters by search term (name)", async () => {
    const alice = makeUser({ id: "u1", name: "Alice Smith" });
    const bob = makeUser({
      id: "u2",
      name: "Bob Jones",
      email: "bob@example.com",
    });
    const prisma = buildPrismaMock([alice, bob]);
    const result = await getUsers(prisma, "condo-1", { search: "alice" });
    assert(result.total === 1, `expected 1 search result, got ${result.total}`);
  });

  await test("getUsers paginates results", async () => {
    const users = Array.from({ length: 25 }, (_, i) =>
      makeUser({
        id: `u${i}`,
        email: `user${i}@example.com`,
        name: `User ${i}`,
      }),
    );
    const prisma = buildPrismaMock(users);
    const page1 = await getUsers(
      prisma,
      "condo-1",
      {},
      { page: 1, pageSize: 10 },
    );
    const page2 = await getUsers(
      prisma,
      "condo-1",
      {},
      { page: 2, pageSize: 10 },
    );
    const page3 = await getUsers(
      prisma,
      "condo-1",
      {},
      { page: 3, pageSize: 10 },
    );
    assert(
      page1.users.length === 10,
      `page1 should have 10 users, got ${page1.users.length}`,
    );
    assert(
      page2.users.length === 10,
      `page2 should have 10 users, got ${page2.users.length}`,
    );
    assert(
      page3.users.length === 5,
      `page3 should have 5 users, got ${page3.users.length}`,
    );
    assert(
      page1.totalPages === 3,
      `expected 3 total pages, got ${page1.totalPages}`,
    );
    assert(page1.total === 25, `total should be 25, got ${page1.total}`);
  });

  // ── getUserById ───────────────────────────────────────────────────────────

  await test("getUserById returns user with units", async () => {
    const user = makeUser({ id: "user-1" });
    const prisma = buildPrismaMock([user]);
    const result = await getUserById(prisma, "user-1");
    assert(result !== null, "should return a user");
    assert(result!.id === "user-1", "should return correct user");
  });

  await test("getUserById returns null for unknown id", async () => {
    const prisma = buildPrismaMock();
    const result = await getUserById(prisma, "does-not-exist");
    assert(result === null, "should return null for unknown id");
  });

  // ── getUserUnits ──────────────────────────────────────────────────────────

  await test("getUserUnits returns units owned by user", async () => {
    const unit1 = makeUnit({ id: "unit-1", currentOwnerId: "user-1" });
    const unit2 = makeUnit({
      id: "unit-2",
      currentOwnerId: "user-1",
      identifier: "A2",
    });
    const unit3 = makeUnit({
      id: "unit-3",
      currentOwnerId: "user-2",
      identifier: "B1",
    });
    const prisma = buildPrismaMock([], [unit1, unit2, unit3]);
    const result = await getUserUnits(prisma, "user-1");
    assert(
      result.length === 2,
      `expected 2 units for user-1, got ${result.length}`,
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
