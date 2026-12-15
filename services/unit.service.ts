import { Prisma } from "@prisma/client";
import type { PrismaClient, UnitType } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UnitFilter {
  search?: string;
  type?: UnitType;
  isActive?: boolean;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginatedUnits {
  units: UnitWithOwner[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type UnitWithOwner = Prisma.UnitGetPayload<{
  include: { currentOwner: true; tenants: true };
}>;

/**
 * UnitWithOwner with Decimal fields converted to plain numbers,
 * for passing across the server→client component boundary.
 */
export type SerializedUnit = Omit<UnitWithOwner, "permilage" | "area"> & {
  permilage: number;
  area: number | null;
};

/**
 * PaginatedUnits with every unit serialized — the shape passed across the
 * server→client component boundary for unit list pages.
 */
export interface SerializedPaginatedUnits {
  units: SerializedUnit[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CreateUnitData {
  condominiumId: string;
  identifier: string;
  type: UnitType;
  floor?: string | null;
  permilage: number;
  area?: number | null;
  currentOwnerId?: string | null;
  isActive?: boolean;
}

export interface UpdateUnitData {
  identifier?: string;
  type?: UnitType;
  floor?: string | null;
  permilage?: number;
  area?: number | null;
  currentOwnerId?: string | null;
  isActive?: boolean;
}

export interface PermilageTotal {
  total: number;
  breakdown: Array<{
    unitId: string;
    identifier: string;
    type: UnitType;
    permilage: number;
  }>;
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

/**
 * Serialize a UnitWithOwner for the server→client boundary.
 * Converts Decimal fields (permilage, area) to plain numbers.
 */
export function serializeUnit(unit: UnitWithOwner): SerializedUnit {
  return {
    ...unit,
    permilage: Number(unit.permilage),
    area: unit.area != null ? Number(unit.area) : null,
  };
}

// ---------------------------------------------------------------------------
// Service functions
// All functions accept a PrismaClient instance (pure, no global import)
// ---------------------------------------------------------------------------

/**
 * List units for a condominium with optional filtering and pagination.
 */
export async function getUnits(
  prisma: PrismaClient,
  condominiumId: string,
  filters: UnitFilter = {},
  pagination: PaginationParams = {},
): Promise<PaginatedUnits> {
  const page = Math.max(1, pagination.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, pagination.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.UnitWhereInput = { condominiumId };

  if (filters.type !== undefined) {
    where.type = filters.type;
  }

  if (filters.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.OR = [
      { identifier: { contains: term, mode: "insensitive" } },
      { floor: { contains: term, mode: "insensitive" } },
    ];
  }

  const [units, total] = await prisma.$transaction([
    prisma.unit.findMany({
      where,
      include: { currentOwner: true, tenants: true },
      orderBy: { identifier: "asc" },
      skip,
      take: pageSize,
    }),
    prisma.unit.count({ where }),
  ]);

  return {
    units: units as UnitWithOwner[],
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Get a single unit by ID, with owner and tenants eagerly loaded.
 */
export async function getUnitById(
  prisma: PrismaClient,
  id: string,
): Promise<UnitWithOwner | null> {
  return prisma.unit.findUnique({
    where: { id },
    include: { currentOwner: true, tenants: true },
  }) as Promise<UnitWithOwner | null>;
}

/**
 * Create a new unit.
 * Throws on duplicate identifier (case-insensitive) within the same condominium.
 */
export async function createUnit(
  prisma: PrismaClient,
  data: CreateUnitData,
): Promise<UnitWithOwner> {
  // Case-insensitive uniqueness check within condominium
  const existing = await prisma.unit.findFirst({
    where: {
      condominiumId: data.condominiumId,
      identifier: { equals: data.identifier, mode: "insensitive" },
    },
  });
  if (existing) {
    throw new Error(
      `A unit with identifier "${data.identifier}" already exists in this condominium.`,
    );
  }

  const unit = await prisma.unit.create({
    data: {
      condominiumId: data.condominiumId,
      identifier: data.identifier,
      type: data.type,
      floor: data.floor ?? null,
      permilage: new Prisma.Decimal(data.permilage),
      area: data.area != null ? new Prisma.Decimal(data.area) : null,
      currentOwnerId: data.currentOwnerId ?? null,
      isActive: data.isActive ?? true,
    },
    include: { currentOwner: true, tenants: true },
  });

  return unit as UnitWithOwner;
}

/**
 * Update unit fields.
 * When identifier changes, re-validates uniqueness within the condominium.
 */
export async function updateUnit(
  prisma: PrismaClient,
  id: string,
  data: UpdateUnitData,
): Promise<UnitWithOwner> {
  // If identifier is being changed, verify uniqueness
  if (data.identifier !== undefined) {
    const target = await prisma.unit.findUniqueOrThrow({ where: { id } });
    const duplicate = await prisma.unit.findFirst({
      where: {
        condominiumId: target.condominiumId,
        identifier: { equals: data.identifier, mode: "insensitive" },
        NOT: { id },
      },
    });
    if (duplicate) {
      throw new Error(
        `A unit with identifier "${data.identifier}" already exists in this condominium.`,
      );
    }
  }

  const unit = await prisma.unit.update({
    where: { id },
    data: {
      ...(data.identifier !== undefined && { identifier: data.identifier }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.floor !== undefined && { floor: data.floor }),
      ...(data.permilage !== undefined && {
        permilage: new Prisma.Decimal(data.permilage),
      }),
      ...(data.area !== undefined && {
        area: data.area != null ? new Prisma.Decimal(data.area) : null,
      }),
      ...(data.currentOwnerId !== undefined && {
        currentOwnerId: data.currentOwnerId,
      }),
      ...(data.isActive !== undefined && { isActive: data.isActive }),
    },
    include: { currentOwner: true, tenants: true },
  });

  return unit as UnitWithOwner;
}

/**
 * Soft-delete a unit by setting isActive = false.
 */
export async function deactivateUnit(
  prisma: PrismaClient,
  id: string,
): Promise<UnitWithOwner> {
  const unit = await prisma.unit.update({
    where: { id },
    data: { isActive: false },
    include: { currentOwner: true, tenants: true },
  });

  return unit as UnitWithOwner;
}

/**
 * Hard-delete a unit record and all its dependent data.
 * Only allowed when the unit is inactive (isActive = false).
 */
export async function deleteUnit(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id } });
  if (unit.isActive) {
    throw new Error("Cannot delete an active unit. Deactivate it first.");
  }

  await prisma.$transaction([
    // Detach any tenants that reference this unit
    prisma.user.updateMany({
      where: { tenantUnitId: id },
      data: { tenantUnitId: null },
    }),
    // Delete payments linked to this unit
    prisma.payment.deleteMany({ where: { unitId: id } }),
    // Delete charges linked to this unit
    prisma.charge.deleteMany({ where: { unitId: id } }),
    // Delete ownership history for this unit
    prisma.unitOwnerHistory.deleteMany({ where: { unitId: id } }),
    // Delete the unit itself
    prisma.unit.delete({ where: { id } }),
  ]);
}

/**
 * Return the total permilage and per-unit breakdown for a condominium.
 * Only considers active units.
 */
export async function getPermilageTotal(
  prisma: PrismaClient,
  condominiumId: string,
  filters: UnitFilter = {},
): Promise<PermilageTotal> {
  const where: Prisma.UnitWhereInput = {
    condominiumId,
    isActive: filters.isActive !== undefined ? filters.isActive : true,
  };

  if (filters.type) {
    where.type = filters.type;
  }

  if (filters.search) {
    const term = filters.search.trim();
    where.OR = [
      { identifier: { contains: term, mode: "insensitive" } },
      { floor: { contains: term, mode: "insensitive" } },
    ];
  }

  const units = await prisma.unit.findMany({
    where,
    select: { id: true, identifier: true, type: true, permilage: true },
    orderBy: { identifier: "asc" },
  });

  const breakdown = units.map((u) => ({
    unitId: u.id,
    identifier: u.identifier,
    type: u.type,
    permilage: Number(u.permilage),
  }));

  const total = breakdown.reduce((sum, u) => sum + u.permilage, 0);

  return { total, breakdown };
}

/**
 * Assign an owner to a unit that currently has no owner.
 * Creates a UnitOwnerHistory record.
 * Throws if the unit already has an owner — use changeOwner instead.
 */
export async function assignOwner(
  prisma: PrismaClient,
  unitId: string,
  ownerId: string,
  changedBy: string,
): Promise<UnitWithOwner> {
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });

  if (unit.currentOwnerId !== null) {
    throw new Error(
      "Unit already has an owner. Use changeOwner to transfer ownership.",
    );
  }

  const [updated] = await prisma.$transaction([
    prisma.unit.update({
      where: { id: unitId },
      data: { currentOwnerId: ownerId },
      include: { currentOwner: true, tenants: true },
    }),
    prisma.unitOwnerHistory.create({
      data: {
        unitId,
        previousOwnerId: null,
        newOwnerId: ownerId,
        changedBy,
      },
    }),
  ]);

  return updated as UnitWithOwner;
}

/**
 * Remove the current owner from a unit, leaving it unassigned.
 * Records the change in UnitOwnerHistory.
 * Throws if the unit has no current owner.
 */
export async function removeOwner(
  prisma: PrismaClient,
  unitId: string,
  changedBy: string,
): Promise<UnitWithOwner> {
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });

  if (unit.currentOwnerId === null) {
    throw new Error("Unit has no current owner to remove.");
  }

  const previousOwnerId = unit.currentOwnerId;

  const [updated] = await prisma.$transaction([
    prisma.unit.update({
      where: { id: unitId },
      data: { currentOwnerId: null },
      include: { currentOwner: true, tenants: true },
    }),
    prisma.unitOwnerHistory.create({
      data: { unitId, previousOwnerId, newOwnerId: null, changedBy },
    }),
  ]);

  return updated as UnitWithOwner;
}

/**
 * Transfer ownership of a unit from its current owner to a new owner.
 * Unlinks the previous owner and records the change in UnitOwnerHistory.
 * Throws if the unit has no current owner — use assignOwner instead.
 */
export async function changeOwner(
  prisma: PrismaClient,
  unitId: string,
  newOwnerId: string,
  changedBy: string,
): Promise<UnitWithOwner> {
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });

  if (unit.currentOwnerId === null) {
    throw new Error(
      "Unit has no current owner. Use assignOwner to set an initial owner.",
    );
  }

  const previousOwnerId = unit.currentOwnerId;

  const [updated] = await prisma.$transaction([
    prisma.unit.update({
      where: { id: unitId },
      data: { currentOwnerId: newOwnerId },
      include: { currentOwner: true, tenants: true },
    }),
    prisma.unitOwnerHistory.create({
      data: {
        unitId,
        previousOwnerId,
        newOwnerId,
        changedBy,
      },
    }),
  ]);

  return updated as UnitWithOwner;
}
