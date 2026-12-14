import { getTranslations, setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { FeesClient } from "./fees-client";
import {
  getQuotas,
  serializeQuotaWithProgress,
} from "@/services/quota.service";
import type {
  QuotaFilter,
  SerializedPaginatedQuotas,
} from "@/services/quota.service";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { Link, redirect } from "@/src/navigation";
import type { QuotaType } from "@prisma/client";

interface FeesPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    search?: string;
    type?: string;
    status?: string;
    kind?: string;
    year?: string;
  }>;
}

export default async function FeesPage({
  params,
  searchParams,
}: FeesPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  setRequestLocale(locale);
  const t = await getTranslations("fees");

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;
  const page = parseInt(resolvedSearch.page || "1", 10);
  const search = resolvedSearch.search || "";
  const typeFilter = resolvedSearch.type || "";
  const statusFilter = resolvedSearch.status || "";
  const kindFilter = resolvedSearch.kind || "";
  const yearFilter = resolvedSearch.year || "";

  // Build filters
  const filters: QuotaFilter = {};

  if (search) {
    filters.search = search;
  }

  if (typeFilter && typeFilter !== "all") {
    filters.type = typeFilter as QuotaType;
  }

  // Status filter: active/completed based on collection percentage
  // We'll handle this in the client component since it requires calculation

  let data: SerializedPaginatedQuotas | null;

  try {
    const result = await getQuotas(prisma, condominiumId, filters, {
      page,
      pageSize: 20,
    });
    data = {
      ...result,
      quotas: result.quotas.map(serializeQuotaWithProgress),
    };
  } catch (error) {
    console.error("Failed to load fees:", error);
    data = null;
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t("listing.title")}
        description={t("listing.description")}
        actions={
          <Link href="/financial/fees/new">
            <Button>{t("listing.createButton")}</Button>
          </Link>
        }
      />
      <FeesClient
        data={data}
        currentPage={page}
        condominiumId={condominiumId}
        searchParams={{
          search,
          type: typeFilter,
          status: statusFilter,
          kind: kindFilter,
          year: yearFilter,
        }}
      />
    </div>
  );
}
