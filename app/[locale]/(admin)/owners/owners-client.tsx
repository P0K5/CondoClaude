"use client";

import { useState, useRef } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FilterBar,
  type FilterDefinition,
} from "@/components/common/FilterBar";
import { EmptyState } from "@/components/common/EmptyState";
import { Users, MoreVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  SerializedPaginatedUsers,
  SerializedUserWithUnits,
} from "@/services/user.service";
import { getUserStatus } from "@/services/user.service";
import type { UserRole } from "@prisma/client";
import {
  updateUserAction,
  deactivateUserAction,
  activateUserAction,
  deleteUserAction,
  changeRoleAction,
} from "./actions";

interface OwnersClientProps {
  data: SerializedPaginatedUsers | null;
  currentPage: number;
  searchParams: {
    search: string;
    role: string;
    status: string;
  };
}

function getRoleBadgeVariant(
  role: UserRole,
): "default" | "secondary" | "outline" {
  switch (role) {
    case "ADMIN":
      return "default";
    case "OWNER":
      return "default";
    case "TENANT":
      return "secondary";
    case "VIEWER":
      return "outline";
    default:
      return "default";
  }
}

function getStatusBadgeVariant(status: string): "success" | "info" | "outline" {
  switch (status) {
    case "Active":
      return "success";
    case "Invited":
      return "info";
    case "Deactivated":
      return "outline";
    default:
      return "outline";
  }
}

export function OwnersClient({
  data,
  currentPage,
  searchParams,
}: OwnersClientProps) {
  const t = useTranslations("owners");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();

  // Local search state — input is controlled locally, navigation is debounced
  const [searchInput, setSearchInput] = useState(searchParams.search || "");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dialog state
  const [editUser, setEditUser] = useState<SerializedUserWithUnits | null>(
    null,
  );
  const [editForm, setEditForm] = useState({
    name: "",
    email: "",
    phone: "",
    nif: "",
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [editPending, setEditPending] = useState(false);

  const [changeRoleUser, setChangeRoleUser] =
    useState<SerializedUserWithUnits | null>(null);
  const [newRole, setNewRole] = useState<UserRole>("OWNER");
  const [roleError, setRoleError] = useState<string | null>(null);
  const [rolePending, setRolePending] = useState(false);

  const [confirmToggleUser, setConfirmToggleUser] =
    useState<SerializedUserWithUnits | null>(null);
  const [togglePending, setTogglePending] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [confirmDeleteUser, setConfirmDeleteUser] =
    useState<SerializedUserWithUnits | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-destructive">{t("error")}</p>
      </div>
    );
  }

  // --- Navigation handlers ---
  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const newParams = new URLSearchParams(params);
      if (value) newParams.set("search", value);
      else newParams.delete("search");
      newParams.set("page", "1");
      router.push(`/${locale}/owners?${newParams.toString()}`);
    }, 350);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== "all") newParams.set(filterId, value);
    else newParams.delete(filterId);
    newParams.set("page", "1");
    router.push(`/${locale}/owners?${newParams.toString()}`);
  };

  const handleReset = () => {
    setSearchInput("");
    router.push(`/${locale}/owners`);
  };

  // --- Edit dialog ---
  function openEdit(user: SerializedUserWithUnits) {
    setEditForm({
      name: user.name ?? "",
      email: user.email ?? "",
      phone: user.phone ?? "",
      nif: user.nif ?? "",
    });
    setEditError(null);
    setEditUser(user);
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setEditError(null);
    setEditPending(true);
    const result = await updateUserAction(editUser.id, {
      name: editForm.name,
      email: editForm.email || undefined,
      phone: editForm.phone || null,
      nif: editForm.nif || null,
    });
    setEditPending(false);
    if (result.success) {
      setEditUser(null);
      router.refresh();
    } else {
      setEditError(result.error);
    }
  }

  // --- Change role dialog ---
  function openChangeRole(user: SerializedUserWithUnits) {
    setNewRole(user.role);
    setRoleError(null);
    setChangeRoleUser(user);
  }

  async function handleChangeRole() {
    if (!changeRoleUser) return;
    setRoleError(null);
    setRolePending(true);
    const result = await changeRoleAction(changeRoleUser.id, newRole);
    setRolePending(false);
    if (result.success) {
      setChangeRoleUser(null);
      router.refresh();
    } else {
      setRoleError(result.error);
    }
  }

  // --- Toggle active dialog ---
  function openToggle(user: SerializedUserWithUnits) {
    setToggleError(null);
    setConfirmToggleUser(user);
  }

  async function handleToggle() {
    if (!confirmToggleUser) return;
    setTogglePending(true);
    setToggleError(null);
    const status = getUserStatus(confirmToggleUser);
    const isActive = status === "Active";
    const result = isActive
      ? await deactivateUserAction(confirmToggleUser.id)
      : await activateUserAction(confirmToggleUser.id);
    setTogglePending(false);
    if (result.success) {
      setConfirmToggleUser(null);
      router.refresh();
    } else {
      setToggleError(result.error);
    }
  }

  // --- Delete dialog ---
  async function handleDelete() {
    if (!confirmDeleteUser) return;
    setDeletePending(true);
    setDeleteError(null);
    const result = await deleteUserAction(confirmDeleteUser.id);
    setDeletePending(false);
    if (result.success) {
      setConfirmDeleteUser(null);
      setDeleteConfirmText("");
      router.refresh();
    } else {
      setDeleteError(result.error);
    }
  }

  const filters: FilterDefinition[] = [
    {
      id: "role",
      label: t("filters.roleFilter"),
      options: [
        { value: "all", label: t("filters.allRoles") },
        { value: "ADMIN", label: t("roles.ADMIN") },
        { value: "OWNER", label: t("roles.OWNER") },
        { value: "TENANT", label: t("roles.TENANT") },
        { value: "VIEWER", label: t("roles.VIEWER") },
      ],
    },
    {
      id: "status",
      label: t("filters.statusFilter"),
      options: [
        { value: "all", label: t("filters.allStatuses") },
        { value: "active", label: t("statusBadges.active") },
        { value: "invited", label: t("statusBadges.invited") },
        { value: "inactive", label: t("statusBadges.inactive") },
      ],
    },
  ];

  const filterValues = {
    role: searchParams.role || "all",
    status: searchParams.status || "all",
  };

  return (
    <div className="flex flex-col flex-1 gap-0">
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

      {/* Content */}
      {data.users.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          {searchInput || searchParams.role || searchParams.status ? (
            <EmptyState
              icon={<Users size={48} />}
              title={t("noResults.title")}
              description={t("noResults.description")}
            />
          ) : (
            <EmptyState
              icon={<Users size={48} />}
              title={t("empty.title")}
              description={t("empty.description")}
              action={{ label: t("inviteButton"), onClick: () => {} }}
            />
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.name")}</TableHead>
                  <TableHead>{t("table.email")}</TableHead>
                  <TableHead>{t("table.role")}</TableHead>
                  <TableHead>{t("table.units")}</TableHead>
                  <TableHead>{t("table.status")}</TableHead>
                  <TableHead className="text-right">
                    {t("table.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((user: SerializedUserWithUnits) => {
                  const userStatus = getUserStatus(user);
                  const isPending = userStatus === "Invited";
                  const isActive = userStatus === "Active";
                  const unitIds = user.ownedUnits
                    .map((u) => u.identifier)
                    .join(", ");

                  return (
                    <TableRow
                      key={user.id}
                      className={isPending ? "opacity-60" : ""}
                    >
                      <TableCell
                        className={cn(
                          "font-medium",
                          isPending && "text-muted-foreground",
                        )}
                      >
                        {user.name}
                      </TableCell>
                      <TableCell
                        className={isPending ? "text-muted-foreground" : ""}
                      >
                        {user.email}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getRoleBadgeVariant(user.role)}>
                          {t(`roles.${user.role}`)}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className={isPending ? "text-muted-foreground" : ""}
                      >
                        {unitIds || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(userStatus)}>
                          {t(
                            `statusBadges.${userStatus === "Deactivated" ? "inactive" : userStatus.toLowerCase()}`,
                          )}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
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
                            <DropdownMenuItem onSelect={() => openEdit(user)}>
                              {t("actions.edit")}
                            </DropdownMenuItem>
                            {!isPending && (
                              <DropdownMenuItem
                                onSelect={() => openChangeRole(user)}
                              >
                                {t("actions.changeRole")}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            {isPending ? (
                              <DropdownMenuItem
                                className="text-destructive"
                                onSelect={() => {
                                  setDeleteError(null);
                                  setConfirmDeleteUser(user);
                                }}
                              >
                                {t("actions.delete")}
                              </DropdownMenuItem>
                            ) : isActive ? (
                              <DropdownMenuItem
                                className="text-destructive"
                                onSelect={() => openToggle(user)}
                              >
                                {t("actions.deactivate")}
                              </DropdownMenuItem>
                            ) : (
                              <>
                                <DropdownMenuItem
                                  onSelect={() => openToggle(user)}
                                >
                                  {t("actions.activate")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onSelect={() => {
                                    setDeleteError(null);
                                    setConfirmDeleteUser(user);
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
                  );
                })}
              </TableBody>
            </Table>
          </div>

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
                    router.push(`/${locale}/owners?${newParams.toString()}`);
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
                    router.push(`/${locale}/owners?${newParams.toString()}`);
                  }}
                >
                  {tCommon("pagination.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Edit Dialog */}
      <Dialog
        open={!!editUser}
        onOpenChange={(open) => {
          if (!open) setEditUser(null);
        }}
      >
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t("editDialog.title")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
            <div className="space-y-1">
              <label className="text-sm font-medium">
                {t("inviteDialog.fields.name")}
              </label>
              <Input
                value={editForm.name}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder={t("inviteDialog.placeholders.name")}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">
                {t("inviteDialog.fields.email")}
              </label>
              <Input
                type="email"
                value={editForm.email}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, email: e.target.value }))
                }
                placeholder={t("inviteDialog.placeholders.email")}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">
                {t("inviteDialog.fields.phone")}
              </label>
              <Input
                value={editForm.phone}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, phone: e.target.value }))
                }
                placeholder={t("inviteDialog.placeholders.phone")}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">
                {t("inviteDialog.fields.nif")}
              </label>
              <Input
                value={editForm.nif}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, nif: e.target.value }))
                }
                placeholder={t("inviteDialog.placeholders.nif")}
              />
            </div>
            {editError && (
              <p className="text-sm text-destructive">{editError}</p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditUser(null)}
              >
                {tCommon("buttons.cancel")}
              </Button>
              <Button type="submit" disabled={editPending}>
                {editPending
                  ? t("editDialog.submitting")
                  : t("editDialog.submitButton")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Change Role Dialog */}
      <Dialog
        open={!!changeRoleUser}
        onOpenChange={(open) => {
          if (!open) setChangeRoleUser(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("changeRoleDialog.title")}</DialogTitle>
            <DialogDescription>
              {changeRoleUser &&
                t("changeRoleDialog.description", {
                  name: changeRoleUser.name ?? changeRoleUser.email,
                })}
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Select
              value={newRole}
              onValueChange={(v) => setNewRole(v as UserRole)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="OWNER">{t("roles.OWNER")}</SelectItem>
                <SelectItem value="TENANT">{t("roles.TENANT")}</SelectItem>
                <SelectItem value="VIEWER">{t("roles.VIEWER")}</SelectItem>
                <SelectItem value="ADMIN">{t("roles.ADMIN")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {roleError && <p className="text-sm text-destructive">{roleError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setChangeRoleUser(null)}>
              {tCommon("buttons.cancel")}
            </Button>
            <Button onClick={handleChangeRole} disabled={rolePending}>
              {rolePending
                ? t("changeRoleDialog.submitting")
                : t("changeRoleDialog.submitButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!confirmDeleteUser}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmDeleteUser(null);
            setDeleteConfirmText("");
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("deleteConfirm.title")}</DialogTitle>
            <DialogDescription>
              {confirmDeleteUser &&
                t("deleteConfirm.description", {
                  name: confirmDeleteUser.name ?? confirmDeleteUser.email,
                })}
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p className="text-sm text-destructive">{deleteError}</p>
          )}
          <Input
            type="text"
            placeholder={
              confirmDeleteUser?.name ?? confirmDeleteUser?.email ?? ""
            }
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDeleteUser(null);
                setDeleteConfirmText("");
              }}
            >
              {t("deleteConfirm.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={
                deletePending ||
                deleteConfirmText !==
                  (confirmDeleteUser?.name ?? confirmDeleteUser?.email ?? "")
              }
            >
              {t("deleteConfirm.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmToggleUser &&
        (() => {
          const status = getUserStatus(confirmToggleUser);
          const isActive = status === "Active";
          const ns = isActive ? "deactivateConfirm" : "activateConfirm";
          return (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open) setConfirmToggleUser(null);
              }}
            >
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>{t(`${ns}.title`)}</DialogTitle>
                  <DialogDescription>
                    {t(`${ns}.description`, {
                      name: confirmToggleUser.name ?? confirmToggleUser.email,
                    })}
                  </DialogDescription>
                </DialogHeader>
                {toggleError && (
                  <p className="text-sm text-destructive">{toggleError}</p>
                )}
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setConfirmToggleUser(null)}
                  >
                    {t(`${ns}.cancel`)}
                  </Button>
                  <Button
                    variant={isActive ? "destructive" : "default"}
                    onClick={handleToggle}
                    disabled={togglePending}
                  >
                    {t(`${ns}.confirm`)}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          );
        })()}
    </div>
  );
}
