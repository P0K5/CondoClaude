import { redirect } from "@/src/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { OwnersClient } from "./owners-client";
import { InviteUserDialog } from "./invite-user-dialog";
import {
  getUsers,
  serializeUserWithUnits,
  type UserFilter,
} from "@/services/user.service";
import { prisma } from "@/lib/prisma";
import type { UserRole } from "@prisma/client";

interface OwnersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    role?: string;
    status?: string;
  }>;
}

export default async function OwnersPage({
  params,
  searchParams,
}: OwnersPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  const t = await getTranslations("owners");

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;
  const page = parseInt(resolvedSearch.page || "1", 10);
  const search = resolvedSearch.search || "";
  const roleFilter = resolvedSearch.role || "";
  const statusFilter = resolvedSearch.status || "";

  // Build filters
  const filters: UserFilter = {};

  if (search) {
    filters.search = search;
  }

  if (roleFilter && roleFilter !== "all") {
    filters.role = roleFilter as UserRole;
  }

  if (statusFilter && statusFilter !== "all") {
    if (statusFilter === "active") {
      filters.isActive = true;
    } else if (statusFilter === "invited") {
      filters.isActive = false;
      filters.invitedAtNotNull = true;
    } else if (statusFilter === "inactive") {
      filters.isActive = false;
      filters.invitedAtNotNull = false;
    }
  }

  let data;
  try {
    data = await getUsers(prisma, condominiumId, filters, {
      page,
      pageSize: 20,
    });
  } catch (error) {
    console.error("Failed to load owners:", error);
    data = null;
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<InviteUserDialog condominiumId={condominiumId} />}
      />
      <OwnersClient
        data={
          data
            ? { ...data, users: data.users.map(serializeUserWithUnits) }
            : null
        }
        currentPage={page}
        searchParams={{
          search,
          role: roleFilter,
          status: statusFilter,
        }}
      />
    </div>
  );
}
