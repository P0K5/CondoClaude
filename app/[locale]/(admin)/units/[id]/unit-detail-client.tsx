"use client";

import { useState } from "react";
import { useRouter, Link } from "@/src/navigation";
import { useTranslations } from "next-intl";
import {
  Home,
  Store,
  Car,
  Package,
  MoreHorizontal,
  Pencil,
  UserX,
  DollarSign,
  CreditCard,
  CalendarDays,
  User,
  Mail,
  BadgeCheck,
} from "lucide-react";
import type { UnitType } from "@prisma/client";
import type { UnitWithOwner } from "@/services/unit.service";
import type { UserWithUnits } from "@/services/user.service";
import { PageHeader } from "@/components/common/PageHeader";
import { KPICard } from "@/components/common/KPICard";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deactivateUnitAction,
  changeOwnerAction,
  assignOwnerAction,
  removeOwnerAction,
} from "@/app/[locale]/(admin)/units/actions";
import UnitFormDialog from "@/components/units/unit-form-dialog";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface OwnerHistoryEntry {
  id: string;
  unitId: string;
  previousOwnerId: string | null;
  newOwnerId: string | null;
  changedAt: Date;
  changedBy: string;
  previousOwner: { id: string; name: string; email: string } | null;
  newOwner: { id: string; name: string; email: string } | null;
}

interface CreditEntryType {
  id: string;
  condominiumId: string;
  unitId: string;
  amount: string;
  source: "BUDGET_REVISION" | "MANUAL";
  sourceRef: string | null;
  relatedPaymentId: string | null;
  notes: string | null;
  createdAt: Date;
}

interface UnitDetailClientProps {
  unit: UnitWithOwner & {
    condominiumId: string;
    permilage: { toString(): string };
    area: { toString(): string } | null;
  };
  ownerHistory: OwnerHistoryEntry[];
  availableUsers: UserWithUnits[];
  creditBalance: string;
  creditEntries: CreditEntryType[];
  locale: string;
}

// ---------------------------------------------------------------------------
// Unit type icon helper
// ---------------------------------------------------------------------------

const UNIT_TYPE_ICONS: Record<UnitType, React.ReactNode> = {
  APARTMENT: <Home size={16} />,
  SHOP: <Store size={16} />,
  GARAGE: <Car size={16} />,
  STORAGE: <Package size={16} />,
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function UnitDetailClient({
  unit,
  ownerHistory,
  availableUsers,
  creditBalance,
  creditEntries,
  locale,
}: UnitDetailClientProps) {
  const t = useTranslations("units.detail");
  const tTypes = useTranslations("units.types");
  const tCommon = useTranslations("common.buttons");
  const tCredit = useTranslations("units.detail.credit");

  const router = useRouter();

  const [editOpen, setEditOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [changeOwnerOpen, setChangeOwnerOpen] = useState(false);
  const [selectedNewOwnerId, setSelectedNewOwnerId] = useState<string>("");
  const [changeOwnerLoading, setChangeOwnerLoading] = useState(false);
  const [changeOwnerError, setChangeOwnerError] = useState<string | null>(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);
  const [removeOwnerOpen, setRemoveOwnerOpen] = useState(false);
  const [removeOwnerLoading, setRemoveOwnerLoading] = useState(false);
  const [creditHistoryOpen, setCreditHistoryOpen] = useState(false);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleDeactivate = async () => {
    setDeactivateLoading(true);
    try {
      const result = await deactivateUnitAction(unit.id);
      if (result.success) {
        router.push("/units");
      }
    } finally {
      setDeactivateLoading(false);
    }
  };

  const handleRemoveOwner = async () => {
    setRemoveOwnerLoading(true);
    try {
      const result = await removeOwnerAction(unit.id);
      if (result.success) {
        setRemoveOwnerOpen(false);
        router.refresh();
      }
    } finally {
      setRemoveOwnerLoading(false);
    }
  };

  const handleChangeOwner = async () => {
    if (!selectedNewOwnerId) return;
    setChangeOwnerLoading(true);
    setChangeOwnerError(null);
    try {
      const action = unit.currentOwnerId
        ? changeOwnerAction(unit.id, selectedNewOwnerId)
        : assignOwnerAction(unit.id, selectedNewOwnerId);
      const result = await action;
      if (result.success) {
        setChangeOwnerOpen(false);
        router.refresh();
      } else {
        setChangeOwnerError(result.error);
      }
    } finally {
      setChangeOwnerLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Derived display values
  // ---------------------------------------------------------------------------

  const typeLabel: Record<UnitType, string> = {
    APARTMENT: tTypes("apartment"),
    SHOP: tTypes("shop"),
    GARAGE: tTypes("garage"),
    STORAGE: tTypes("storage"),
  };

  const unitTitle = `${t("headerTitle", { identifier: unit.identifier })} — ${unit.floor ? `${unit.floor} ` : ""}${typeLabel[unit.type]}`;
  const permilageDisplay = Number(unit.permilage)
    .toFixed(3)
    .replace(/\.?0+$/, "");
  const areaDisplay = unit.area ? `${Number(unit.area).toFixed(2)} m²` : "—";

  // Credit-related computations
  const creditBalanceNum = Number(creditBalance);
  const creditBalanceFormatted = creditBalanceNum.toFixed(2).replace(".", ",");
  const sourceLabel = (source: "BUDGET_REVISION" | "MANUAL") =>
    tCredit(`source.${source}`);
  const amountDisplay = (amount: string) => {
    const num = Number(amount);
    const sign = num >= 0 ? "+" : "";
    const formatted = Math.abs(num).toFixed(2).replace(".", ",");
    return `${sign}€${formatted}`;
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      {/* Breadcrumb */}
      <div className="py-3">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/units">{t("breadcrumbUnits")}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>
                {t("breadcrumbUnit", { identifier: unit.identifier })}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Page Header */}
      <PageHeader
        title={unitTitle}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <Pencil size={14} className="mr-1.5" />
              {tCommon("edit")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("moreActions")}
                >
                  <MoreHorizontal size={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-status-danger focus:text-status-danger"
                  onClick={() => setDeactivateOpen(true)}
                  disabled={!unit.isActive}
                >
                  <UserX size={14} className="mr-2" />
                  {t("deactivate")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Two-column info cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        {/* Unit Details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("unitDetails.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-24">
                {t("unitDetails.type")}
              </span>
              <span className="flex items-center gap-1.5">
                {UNIT_TYPE_ICONS[unit.type]}
                {typeLabel[unit.type]}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-24">
                {t("unitDetails.floor")}
              </span>
              <span>{unit.floor || "—"}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-24">
                {t("unitDetails.permilage")}
              </span>
              <span>{permilageDisplay}‰</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-24">
                {t("unitDetails.area")}
              </span>
              <span>{areaDisplay}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-24">
                {t("unitDetails.status")}
              </span>
              <StatusBadge
                status={unit.isActive ? "ACTIVE" : "INACTIVE"}
                size="sm"
              />
            </div>
          </CardContent>
        </Card>

        {/* Current Owner */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("currentOwner.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {unit.currentOwner ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm">
                  <User size={14} className="text-muted-foreground" />
                  <span className="font-medium">{unit.currentOwner.name}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Mail size={14} className="text-muted-foreground" />
                  <span className="text-muted-foreground">
                    {unit.currentOwner.email}
                  </span>
                </div>
                {unit.currentOwner.nif && (
                  <div className="flex items-center gap-2 text-sm">
                    <BadgeCheck size={14} className="text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {t("currentOwner.nif")}: {unit.currentOwner.nif}
                    </span>
                  </div>
                )}
                <div className="flex gap-2 mt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChangeOwnerOpen(true)}
                  >
                    {t("currentOwner.changeOwner")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setRemoveOwnerOpen(true)}
                  >
                    {t("currentOwner.removeOwner")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t("currentOwner.noOwner")}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setChangeOwnerOpen(true)}
                >
                  {t("currentOwner.assignOwner")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Credit Balance */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{tCredit("balance")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {creditBalanceNum > 0 ? (
              <>
                <div className="flex items-center gap-2">
                  <CreditCard size={16} className="text-green-600" />
                  <span className="text-lg font-semibold text-green-600">
                    €{creditBalanceFormatted}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {tCredit("autoApplied")}
                </p>
                <button
                  onClick={() => setCreditHistoryOpen(!creditHistoryOpen)}
                  className="text-sm text-blue-600 hover:text-blue-700 underline"
                >
                  {creditHistoryOpen ? "Hide" : "Show"} {tCredit("history")}
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {tCredit("noCredit")}
                </p>
                <button
                  onClick={() => setCreditHistoryOpen(!creditHistoryOpen)}
                  className="text-sm text-blue-600 hover:text-blue-700 underline"
                  disabled={creditEntries.length === 0}
                >
                  {creditHistoryOpen ? "Hide" : "Show"} {tCredit("history")}
                </button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Credit History Expandable Section */}
      {creditHistoryOpen && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">{tCredit("history")}</CardTitle>
          </CardHeader>
          <CardContent>
            {creditEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                {tCredit("noHistory")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-2 px-3 font-medium text-muted-foreground">
                        {tCredit("date")}
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">
                        {tCredit("amount")}
                      </th>
                      <th className="text-left py-2 px-3 font-medium text-muted-foreground">
                        {tCredit("source_label")}
                      </th>
                      <th className="text-left py-2 px-3 font-medium text-muted-foreground">
                        {tCredit("notes")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {creditEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <td className="py-2 px-3 text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2 px-3 text-right font-medium">
                          {amountDisplay(entry.amount)}
                        </td>
                        <td className="py-2 px-3 text-muted-foreground">
                          {sourceLabel(entry.source)}
                        </td>
                        <td className="py-2 px-3 text-muted-foreground">
                          {entry.notes || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tabs */}
      <div className="mt-6 flex-1">
        <Tabs defaultValue="financial">
          <TabsList>
            <TabsTrigger value="financial">
              {t("tabs.financialSummary")}
            </TabsTrigger>
            <TabsTrigger value="payments">
              {t("tabs.paymentHistory")}
            </TabsTrigger>
            <TabsTrigger value="ownership">
              {t("tabs.ownerHistory")}
            </TabsTrigger>
          </TabsList>

          {/* Financial Summary */}
          <TabsContent value="financial" className="mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <KPICard
                icon={<DollarSign size={20} />}
                label={t("financialSummary.outstanding")}
                value="€ 0,00"
              />
              <KPICard
                icon={<CreditCard size={20} />}
                label={t("financialSummary.paidThisYear")}
                value="€ 0,00"
              />
              <KPICard
                icon={<CalendarDays size={20} />}
                label={t("financialSummary.nextDue")}
                value={t("financialSummary.notAvailable")}
              />
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              {t("financialSummary.placeholder")}
            </p>
          </TabsContent>

          {/* Payment History */}
          <TabsContent value="payments" className="mt-4">
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground text-sm">
                  {t("paymentHistory.placeholder")}
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Owner History */}
          <TabsContent value="ownership" className="mt-4">
            {ownerHistory.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground text-sm">
                    {t("ownerHistory.empty")}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="pt-6">
                  <ol className="relative border-l border-border ml-2 space-y-6">
                    {ownerHistory.map((entry) => (
                      <li key={entry.id} className="ml-6">
                        <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border border-background bg-primary" />
                        <p className="text-sm font-medium">
                          {entry.newOwner
                            ? t("ownerHistory.changedTo", {
                                name: entry.newOwner.name,
                              })
                            : t("ownerHistory.ownerRemoved")}
                        </p>
                        {entry.previousOwner && (
                          <p className="text-xs text-muted-foreground">
                            {t("ownerHistory.from", {
                              name: entry.previousOwner.name,
                            })}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {new Date(entry.changedAt).toLocaleDateString()}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("ownerHistory.changedBy", { by: entry.changedBy })}
                        </p>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Edit Unit Dialog */}
      <UnitFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        unit={{
          id: unit.id,
          identifier: unit.identifier,
          type: unit.type,
          floor: unit.floor,
          permilage: Number(unit.permilage),
          area: unit.area ? Number(unit.area) : null,
          currentOwnerId: unit.currentOwnerId,
          condominiumId: unit.condominiumId,
        }}
        condominiumId={unit.condominiumId}
        availableUsers={availableUsers}
        currentPermilageTotal={Number(unit.permilage)}
      />

      {/* Deactivate Confirm Dialog */}
      <ConfirmDialog
        open={deactivateOpen}
        onOpenChange={setDeactivateOpen}
        title={t("deactivateDialog.title")}
        description={t("deactivateDialog.description", {
          identifier: unit.identifier,
        })}
        confirmLabel={t("deactivate")}
        onConfirm={handleDeactivate}
        isLoading={deactivateLoading}
      />

      {/* Remove Owner Confirm Dialog */}
      <ConfirmDialog
        open={removeOwnerOpen}
        onOpenChange={setRemoveOwnerOpen}
        title={t("currentOwner.removeOwnerConfirmTitle")}
        description={t("currentOwner.removeOwnerConfirmDescription", {
          name: unit.currentOwner?.name ?? "",
        })}
        confirmLabel={t("currentOwner.removeOwner")}
        onConfirm={handleRemoveOwner}
        isLoading={removeOwnerLoading}
      />

      {/* Change Owner Dialog */}
      <Dialog open={changeOwnerOpen} onOpenChange={setChangeOwnerOpen}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>
              {unit.currentOwner
                ? t("changeOwnerDialog.titleChange")
                : t("changeOwnerDialog.titleAssign")}
            </DialogTitle>
          </DialogHeader>

          <div className="py-4 space-y-4">
            {changeOwnerError && (
              <div className="p-3 rounded-lg bg-status-danger/10 border border-status-danger/20">
                <p className="text-sm text-status-danger">{changeOwnerError}</p>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t("changeOwnerDialog.selectLabel")}
              </label>
              <Select
                value={selectedNewOwnerId}
                onValueChange={setSelectedNewOwnerId}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={t("changeOwnerDialog.placeholder")}
                  />
                </SelectTrigger>
                <SelectContent>
                  {availableUsers
                    .filter((u) => u.id !== unit.currentOwnerId)
                    .map((user) => (
                      <SelectItem key={user.id} value={user.id}>
                        {user.name} — {user.email}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setChangeOwnerOpen(false)}
              disabled={changeOwnerLoading}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={handleChangeOwner}
              disabled={!selectedNewOwnerId || changeOwnerLoading}
            >
              {changeOwnerLoading
                ? t("changeOwnerDialog.submitting")
                : t("changeOwnerDialog.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
