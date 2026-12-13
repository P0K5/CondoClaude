import { redirect } from "@/src/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { UnitsClient } from "./units-client";
import { getUnits, getPermilageTotal } from "@/services/unit.service";
import type { UnitFilter } from "@/services/unit.service";
import { getUsers, serializeUserWithUnits } from "@/services/user.service";
import { prisma } from "@/lib/prisma";
import type { UnitType } from "@prisma/client";

interface UnitsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    type?: string;
    status?: string;
  }>;
}

export default async function UnitsPage({
  params,
  searchParams,
}: UnitsPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  const t = await getTranslations("units");

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;
  const page = parseInt(resolvedSearch.page || "1", 10);
  const search = resolvedSearch.search || "";
  const typeFilter = resolvedSearch.type || "";
  const statusFilter = resolvedSearch.status || "";

  // Build filters
  const filters: UnitFilter = {};

  if (search) {
    filters.search = search;
  }

  if (typeFilter && typeFilter !== "all") {
    filters.type = typeFilter as UnitType;
  }

  if (statusFilter && statusFilter !== "all") {
    if (statusFilter === "active") {
      filters.isActive = true;
    } else if (statusFilter === "inactive") {
      filters.isActive = false;
    }
  }

  let data;
  let permilage;
  let usersData;

  try {
    [data, permilage, usersData] = await Promise.all([
      getUnits(prisma, condominiumId, filters, { page, pageSize: 20 }),
      getPermilageTotal(prisma, condominiumId, filters),
      getUsers(prisma, condominiumId, {}, { page: 1, pageSize: 100 }),
    ]);
  } catch (error) {
    console.error("Failed to load units:", error);
    data = null;
    permilage = null;
    usersData = null;
  }

  // Prisma Decimal fields can't cross the server→client boundary — convert to numbers.
  const serializeUnit = (unit: {
    permilage: unknown;
    area: unknown;
    [key: string]: unknown;
  }) => ({
    ...unit,
    permilage: Number(unit.permilage),
    area: unit.area != null ? Number(unit.area) : null,
  });

  const serializedData = data
    ? {
        ...data,
        units: data.units.map(serializeUnit),
      }
    : null;

  const serializedUsers = usersData?.users.map(serializeUserWithUnits) ?? [];

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t("listing.title")}
        description={t("listing.description")}
      />
      <UnitsClient
        data={serializedData as typeof data}
        permilage={permilage}
        currentPage={page}
        condominiumId={condominiumId}
        availableUsers={serializedUsers}
        searchParams={{
          search,
          type: typeFilter,
          status: statusFilter,
        }}
      />
    </div>
  );
}
