"use client";

import { useState, useRef } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  FilterBar,
  type FilterDefinition,
} from "@/components/common/FilterBar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/common/EmptyState";
import { PermilageBar } from "@/components/units/permilage-bar";
import UnitFormDialog from "@/components/units/unit-form-dialog";
import {
  Building2,
  Home,
  Store,
  Car,
  Package,
  MoreVertical,
} from "lucide-react";
import type {
  PaginatedUnits,
  UnitWithOwner,
  PermilageTotal,
} from "@/services/unit.service";
import type { SerializedUserWithUnits } from "@/services/user.service";
import { toggleUnitActiveAction, deleteUnitAction } from "./actions";
import type { UnitType } from "@prisma/client";

interface UnitsClientProps {
  data: PaginatedUnits | null;
  permilage: PermilageTotal | null;
  currentPage: number;
  condominiumId: string;
  availableUsers: SerializedUserWithUnits[];
  searchParams: {
    search: string;
    type: string;
    status: string;
  };
}

function getTypeIcon(type: UnitType) {
  switch (type) {
    case "APARTMENT":
      return <Home size={16} className="text-muted-foreground" />;
    case "SHOP":
      return <Store size={16} className="text-muted-foreground" />;
    case "GARAGE":
      return <Car size={16} className="text-muted-foreground" />;
    case "STORAGE":
      return <Package size={16} className="text-muted-foreground" />;
    default:
      return <Home size={16} className="text-muted-foreground" />;
  }
}

function getStatusBadgeVariant(isActive: boolean): "success" | "outline" {
  return isActive ? "success" : "outline";
}

export function UnitsClient({
  data,
  permilage,
  currentPage,
  condominiumId,
  availableUsers,
  searchParams,
}: UnitsClientProps) {
  const t = useTranslations("units");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const locale = useLocale();
  const params = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchParams.search || "");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editUnit, setEditUnit] = useState<UnitWithOwner | null>(null);
  const [confirmToggleUnit, setConfirmToggleUnit] =
    useState<UnitWithOwner | null>(null);
  const [confirmDeleteUnit, setConfirmDeleteUnit] =
    useState<UnitWithOwner | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-status-danger">{t("listing.error")}</p>
      </div>
    );
  }

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const newParams = new URLSearchParams(params);
      if (value) newParams.set("search", value);
      else newParams.delete("search");
      newParams.set("page", "1");
      router.push(`/${locale}/units?${newParams.toString()}`);
    }, 350);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== "all") newParams.set(filterId, value);
    else newParams.delete(filterId);
    newParams.set("page", "1");
    router.push(`/${locale}/units?${newParams.toString()}`);
  };

  const handleReset = () => {
    setSearchInput("");
    router.push(`/${locale}/units`);
  };

  const filters: FilterDefinition[] = [
    {
      id: "type",
      label: t("filters.typeFilter"),
      options: [
        { value: "all", label: t("filters.allTypes") },
        { value: "APARTMENT", label: t("typeLabels.APARTMENT") },
        { value: "SHOP", label: t("typeLabels.SHOP") },
        { value: "GARAGE", label: t("typeLabels.GARAGE") },
        { value: "STORAGE", label: t("typeLabels.STORAGE") },
      ],
    },
    {
      id: "status",
      label: t("filters.statusFilter"),
      options: [
        { value: "all", label: t("filters.allStatuses") },
        { value: "active", label: t("statusBadges.active") },
        { value: "inactive", label: t("statusBadges.inactive") },
      ],
    },
  ];

  const filterValues = {
    type: searchParams.type || "all",
    status: searchParams.status || "all",
  };

  const TYPE_ORDER: Record<string, number> = {
    APARTMENT: 0,
    SHOP: 1,
    GARAGE: 2,
    STORAGE: 3,
  };
  const permilageBarUnits =
    permilage?.breakdown
      .map((b) => ({
        identifier: b.identifier,
        type: b.type,
        permilage: b.permilage,
      }))
      .sort(
        (a, b) => (TYPE_ORDER[a.type] ?? 99) - (TYPE_ORDER[b.type] ?? 99),
      ) ?? [];

  const isFiltered = !!(
    searchInput ||
    searchParams.type ||
    searchParams.status
  );

  return (
    <div className="flex flex-col flex-1 gap-0">
      {/* Permilage Bar */}
      {permilage && permilageBarUnits.length > 0 && (
        <div className="py-4 border-b border-border">
          <PermilageBar units={permilageBarUnits} isFiltered={isFiltered} />
        </div>
      )}

      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        values={filterValues}
        onFilterChange={handleFilterChange}
        searchValue={searchInput}
        onSearchChange={handleSearchChange}
        onReset={handleReset}
        searchPlaceholder={t("filters.searchPlaceholder")}
      />

      {/* Add Unit Dialog */}
      <UnitFormDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        mode="create"
        condominiumId={condominiumId}
        availableUsers={availableUsers}
        currentPermilageTotal={permilage?.total ?? 0}
      />

      {/* Edit Unit Dialog */}
      {editUnit && (
        <UnitFormDialog
          open={!!editUnit}
          onOpenChange={(open) => {
            if (!open) setEditUnit(null);
          }}
          mode="edit"
          unit={{
            id: editUnit.id,
            identifier: editUnit.identifier,
            type: editUnit.type,
            floor: editUnit.floor,
            permilage: Number(editUnit.permilage),
            area: editUnit.area ? Number(editUnit.area) : null,
            currentOwnerId: editUnit.currentOwnerId,
            condominiumId,
          }}
          condominiumId={condominiumId}
          availableUsers={availableUsers}
          currentPermilageTotal={
            (permilage?.total ?? 0) - Number(editUnit.permilage)
          }
        />
      )}

      {/* Deactivate/Activate confirmation dialog */}
      {confirmToggleUnit && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmToggleUnit(null);
          }}
        >
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {confirmToggleUnit.isActive
                  ? t("actions.deactivate")
                  : t("actions.activate")}{" "}
                {confirmToggleUnit.identifier}
              </DialogTitle>
              <DialogDescription>
                {confirmToggleUnit.isActive
                  ? t("actions.deactivateConfirm")
                  : t("actions.activateConfirm")}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setConfirmToggleUnit(null)}
              >
                {t("form.cancel")}
              </Button>
              <Button
                variant={confirmToggleUnit.isActive ? "destructive" : "default"}
                onClick={async () => {
                  await toggleUnitActiveAction(
                    confirmToggleUnit.id,
                    confirmToggleUnit.isActive,
                  );
                  setConfirmToggleUnit(null);
                  router.refresh();
                }}
              >
                {confirmToggleUnit.isActive
                  ? t("actions.deactivate")
                  : t("actions.activate")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete confirmation dialog */}
      <Dialog
        open={!!confirmDeleteUnit}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmDeleteUnit(null);
            setDeleteConfirmText("");
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {t("actions.delete")} {confirmDeleteUnit?.identifier}
            </DialogTitle>
            <DialogDescription>
              {confirmDeleteUnit &&
                t("actions.deleteConfirm", {
                  identifier: confirmDeleteUnit.identifier,
                })}
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p className="text-sm text-destructive">{deleteError}</p>
          )}
          <input
            type="text"
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder={confirmDeleteUnit?.identifier ?? ""}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDeleteUnit(null);
                setDeleteConfirmText("");
              }}
            >
              {t("form.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={
                deletePending ||
                deleteConfirmText !== confirmDeleteUnit?.identifier
              }
              onClick={async () => {
                if (!confirmDeleteUnit) return;
                setDeletePending(true);
                setDeleteError(null);
                const result = await deleteUnitAction(confirmDeleteUnit.id);
                setDeletePending(false);
                if (result.success) {
                  setConfirmDeleteUnit(null);
                  setDeleteConfirmText("");
                  router.refresh();
                } else {
                  setDeleteError(result.error);
                }
              }}
            >
              {t("actions.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Content */}
      {data.units.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          {searchInput || searchParams.type || searchParams.status ? (
            <EmptyState
              icon={<Building2 size={48} />}
              title={t("listing.noResults.title")}
              description={t("listing.noResults.description")}
            />
          ) : (
            <EmptyState
              icon={<Building2 size={48} />}
              title={t("listing.empty.title")}
              description={t("listing.empty.description")}
              action={{
                label: t("listing.addButton"),
                onClick: () => setAddDialogOpen(true),
              }}
            />
          )}
        </div>
      ) : (
        <>
          {/* Add Unit button above table */}
          <div className="flex justify-end py-3">
            <Button onClick={() => setAddDialogOpen(true)}>
              {t("listing.addButton")}
            </Button>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.identifier")}</TableHead>
                  <TableHead>{t("table.type")}</TableHead>
                  <TableHead>{t("table.floor")}</TableHead>
                  <TableHead>{t("table.permilage")}</TableHead>
                  <TableHead>{t("table.owner")}</TableHead>
                  <TableHead>{t("table.status")}</TableHead>
                  <TableHead className="text-right">
                    {t("table.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.units.map((unit: UnitWithOwner) => (
                  <TableRow
                    key={unit.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => router.push(`/${locale}/units/${unit.id}`)}
                  >
                    <TableCell className="font-medium">
                      {unit.identifier}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getTypeIcon(unit.type)}
                        <span>{t(`typeLabels.${unit.type}`)}</span>
                      </div>
                    </TableCell>
                    <TableCell>{unit.floor ?? "—"}</TableCell>
                    <TableCell>{Number(unit.permilage)}‰</TableCell>
                    <TableCell>{unit.currentOwner?.name ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={getStatusBadgeVariant(unit.isActive)}>
                        {unit.isActive
                          ? t("statusBadges.active")
                          : t("statusBadges.inactive")}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className="text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                          >
                            <MoreVertical size={16} />
                            <span className="sr-only">
                              {t("table.actions")}
                            </span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() =>
                              router.push(`/${locale}/units/${unit.id}`)
                            }
                          >
                            {t("actions.view")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setEditUnit(unit)}>
                            {t("actions.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {unit.isActive ? (
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setConfirmToggleUnit(unit)}
                            >
                              {t("actions.deactivate")}
                            </DropdownMenuItem>
                          ) : (
                            <>
                              <DropdownMenuItem
                                onClick={() => setConfirmToggleUnit(unit)}
                              >
                                {t("actions.activate")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => {
                                  setDeleteError(null);
                                  setConfirmDeleteUnit(unit);
                                }}
                              >
                                {t("actions.delete")}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between py-4 border-t border-border">
              <p className="text-sm text-muted-foreground">
                {tCommon("pagination.page")} {data.page}{" "}
                {tCommon("pagination.of")} {data.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === 1}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set("page", String(data.page - 1));
                    router.push(`/units?${newParams.toString()}`);
                  }}
                >
                  {tCommon("pagination.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === data.totalPages}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set("page", String(data.page + 1));
                    router.push(`/units?${newParams.toString()}`);
                  }}
                >
                  {tCommon("pagination.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
