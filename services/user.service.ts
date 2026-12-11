import type { PrismaClient, UserRole, Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UserFilter {
  search?: string;
  role?: UserRole;
  isActive?: boolean;
  invitedAtNotNull?: boolean;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginatedUsers {
  users: UserWithUnits[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type UserWithUnits = Prisma.UserGetPayload<{
  include: { ownedUnits: true; tenantUnit: true };
}>;

/**
 * UserWithUnits with Decimal fields on nested unit relations converted to
 * plain numbers, for passing across the server→client component boundary.
 */
export type SerializedUnit = Omit<
  UserWithUnits["ownedUnits"][number],
  "permilage" | "area"
> & {
  permilage: number;
  area: number | null;
};

export type SerializedUserWithUnits = Omit<
  UserWithUnits,
  "ownedUnits" | "tenantUnit"
> & {
  ownedUnits: SerializedUnit[];
  tenantUnit: SerializedUnit | null;
};

export interface SerializedPaginatedUsers {
  users: SerializedUserWithUnits[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface InviteUserData {
  condominiumId: string;
  email: string;
  name: string;
  phone?: string | null;
  nif?: string | null;
  role?: UserRole;
  locale?: string;
  tenantUnitId?: string | null;
  invitedBy: string;
}

export interface UpdateUserData {
  name?: string;
  email?: string;
  phone?: string | null;
  nif?: string | null;
  role?: UserRole;
  locale?: string;
  tenantUnitId?: string | null;
}

export type UserStatus = "Active" | "Invited" | "Deactivated";

export function getUserStatus(user: {
  isActive: boolean;
  invitedAt: Date | null;
}): UserStatus {
  if (user.isActive) return "Active";
  if (user.invitedAt !== null) return "Invited";
  return "Deactivated";
}

/**
 * Serialize a UserWithUnits for the server→client boundary.
 * Converts Decimal fields on nested unit relations to plain numbers.
 */
export function serializeUserWithUnits(
  user: UserWithUnits,
): SerializedUserWithUnits {
  const serializeUnit = (
    u: UserWithUnits["ownedUnits"][number],
  ): SerializedUnit => ({
    ...u,
    permilage: Number(u.permilage),
    area: u.area != null ? Number(u.area) : null,
  });
  return {
    ...user,
    ownedUnits: user.ownedUnits.map(serializeUnit),
    tenantUnit: user.tenantUnit ? serializeUnit(user.tenantUnit) : null,
  };
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const NIF_REGEX = /^\d{9}$/;

export function validateNif(nif: string): boolean {
  return NIF_REGEX.test(nif);
}

// ---------------------------------------------------------------------------
// Service functions
// All functions accept a PrismaClient instance (pure, no global import)
// ---------------------------------------------------------------------------

/**
 * List users for a condominium with optional filtering and pagination.
 */
export async function getUsers(
  prisma: PrismaClient,
  condominiumId: string,
  filters: UserFilter = {},
  pagination: PaginationParams = {},
): Promise<PaginatedUsers> {
  const page = Math.max(1, pagination.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, pagination.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.UserWhereInput = { condominiumId };

  if (filters.role !== undefined) {
    where.role = filters.role;
  }

  if (filters.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  if (filters.invitedAtNotNull !== undefined) {
    where.invitedAt = filters.invitedAtNotNull ? { not: null } : null;
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
    ];
  }

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      include: { ownedUnits: true, tenantUnit: true },
      orderBy: { name: "asc" },
      skip,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users: users as UserWithUnits[],
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Get a single user by ID, with owned and tenant units eagerly loaded.
 */
export async function getUserById(
  prisma: PrismaClient,
  id: string,
): Promise<UserWithUnits | null> {
  return prisma.user.findUnique({
    where: { id },
    include: { ownedUnits: true, tenantUnit: true },
  }) as Promise<UserWithUnits | null>;
}

/**
 * Create an invited (inactive) user record.
 * Does NOT send the invitation email — that is the responsibility of the
 * Server Action which calls signIn("email", ...) after this succeeds.
 *
 * Throws on duplicate email (case-insensitive) or invalid NIF.
 */
export async function inviteUser(
  prisma: PrismaClient,
  data: InviteUserData,
): Promise<UserWithUnits> {
  if (data.nif && !validateNif(data.nif)) {
    throw new Error("NIF must be exactly 9 digits.");
  }

  // Case-insensitive uniqueness check
  const existing = await prisma.user.findFirst({
    where: { email: { equals: data.email, mode: "insensitive" } },
  });
  if (existing) {
    throw new Error(`A user with email "${data.email}" already exists.`);
  }

  const user = await prisma.user.create({
    data: {
      condominiumId: data.condominiumId,
      email: data.email.toLowerCase(),
      name: data.name,
      phone: data.phone ?? null,
      nif: data.nif ?? null,
      role: data.role ?? "OWNER",
      locale: data.locale ?? "pt",
      isActive: false,
      invitedAt: new Date(),
      invitedBy: data.invitedBy,
      tenantUnitId: data.tenantUnitId ?? null,
    },
    include: { ownedUnits: true, tenantUnit: true },
  });

  return user as UserWithUnits;
}

/**
 * Update user profile fields. Validates NIF format when provided.
 */
export async function updateUser(
  prisma: PrismaClient,
  id: string,
  data: UpdateUserData,
): Promise<UserWithUnits> {
  if (data.nif && !validateNif(data.nif)) {
    throw new Error("NIF must be exactly 9 digits.");
  }

  if (data.email) {
    const conflict = await prisma.user.findFirst({
      where: {
        email: { equals: data.email, mode: "insensitive" },
        NOT: { id },
      },
    });
    if (conflict) {
      throw new Error(`A user with email "${data.email}" already exists.`);
    }
  }

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.email !== undefined && { email: data.email }),
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.nif !== undefined && { nif: data.nif }),
      ...(data.role !== undefined && { role: data.role }),
      ...(data.locale !== undefined && { locale: data.locale }),
      ...(data.tenantUnitId !== undefined && {
        tenantUnitId: data.tenantUnitId,
      }),
    },
    include: { ownedUnits: true, tenantUnit: true },
  });

  return user as UserWithUnits;
}

/**
 * Soft-delete a user by setting isActive = false.
 * Refuses to deactivate the last active ADMIN in the condominium.
 */
export async function deactivateUser(
  prisma: PrismaClient,
  id: string,
): Promise<UserWithUnits> {
  const target = await prisma.user.findUniqueOrThrow({ where: { id } });

  if (target.role === "ADMIN") {
    const adminCount = await prisma.user.count({
      where: {
        condominiumId: target.condominiumId,
        role: "ADMIN",
        isActive: true,
      },
    });
    if (adminCount <= 1) {
      throw new Error("Cannot deactivate the last active administrator.");
    }
  }

  const user = await prisma.user.update({
    where: { id },
    data: { isActive: false },
    include: { ownedUnits: true, tenantUnit: true },
  });

  return user as UserWithUnits;
}

/**
 * Hard-delete a user record.
 * Refuses to delete the last active ADMIN in the condominium.
 */
export async function deleteUser(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const target = await prisma.user.findUniqueOrThrow({ where: { id } });

  if (target.role === "ADMIN" && target.isActive) {
    const adminCount = await prisma.user.count({
      where: {
        condominiumId: target.condominiumId,
        role: "ADMIN",
        isActive: true,
      },
    });
    if (adminCount <= 1) {
      throw new Error("Cannot delete the last active administrator.");
    }
  }

  await prisma.user.delete({ where: { id } });
}

/**
 * Change a user's role.
 * Prevents the last active ADMIN from being demoted.
 */
export async function changeRole(
  prisma: PrismaClient,
  userId: string,
  newRole: UserRole,
): Promise<UserWithUnits> {
  const target = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (target.role === "ADMIN" && newRole !== "ADMIN") {
    const adminCount = await prisma.user.count({
      where: {
        condominiumId: target.condominiumId,
        role: "ADMIN",
        isActive: true,
      },
    });
    if (adminCount <= 1) {
      throw new Error("Cannot demote the last active administrator.");
    }
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: { role: newRole },
    include: { ownedUnits: true, tenantUnit: true },
  });

  return user as UserWithUnits;
}

/**
 * Return all units owned by a user (via the UnitOwner relation).
 */
export async function getUserUnits(prisma: PrismaClient, userId: string) {
  return prisma.unit.findMany({
    where: { currentOwnerId: userId },
    orderBy: { identifier: "asc" },
  });
}
