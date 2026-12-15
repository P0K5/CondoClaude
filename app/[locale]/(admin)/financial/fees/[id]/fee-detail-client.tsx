"use client";

import { useState } from "react";
import { useRouter } from "@/src/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { QuotaType, DistributionMethod } from "@prisma/client";
import type { SerializedQuotaWithCharges } from "@/services/quota.service";
import { PageHeader } from "@/components/common/PageHeader";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusBadge, type StatusType } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { deleteQuotaAction } from "@/app/[locale]/(admin)/financial/fees/actions";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SerializedRelatedCharge {
  id: string;
  kind: string;
  unitId: string;
  unit: {
    identifier: string;
    currentOwner: { name: string } | null;
  };
  parentChargeId: string | null;
  amount: number;
  paidAmount: number;
  status: string;
  dueDate: string;
  createdAt: string;
}

interface FeeDetailClientProps {
  quota: SerializedQuotaWithCharges;
  relatedCharges?: SerializedRelatedCharge[];
}

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

function formatCurrency(
  amount: string | number | { toString(): string },
): string {
  return Number(amount).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

function getStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "default" {
  switch (status) {
    case "PAID":
      return "success";
    case "PARTIAL":
      return "warning";
    case "PENDING":
      return "default";
    case "OVERDUE":
      return "danger";
    default:
      return "default";
  }
}

function KindBadge({ kind }: { kind: string }) {
  const kindVariant: Record<
    string,
    "default" | "secondary" | "destructive" | "outline"
  > = {
    BUDGET: "secondary",
    PENALTY: "destructive",
    ADJUSTMENT: "outline",
  };
  return (
    <Badge variant={kindVariant[kind] ?? "secondary"} className="text-xs">
      {kind}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function FeeDetailClient({
  quota,
  relatedCharges = [],
}: FeeDetailClientProps) {
  const t = useTranslations("fees.detail");
  const tTypes = useTranslations("fees.wizard.types");
  const tMethods = useTranslations("fees.wizard.methods");
  const tCommon = useTranslations("common.buttons");

  const router = useRouter();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      const result = await deleteQuotaAction(quota.id);
      if (result.success) {
        router.push("/financial/fees");
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  // Check if quota has payments (disable delete if true)
  const hasPayments = quota.charges.some((c) => c.payments.length > 0);

  // ---------------------------------------------------------------------------
  // Calculate statistics
  // ---------------------------------------------------------------------------

  const totalAmount = quota.charges.reduce(
    (sum, c) => sum + Number(c.amount),
    0,
  );
  const totalPaid = quota.charges.reduce(
    (sum, c) => sum + Number(c.paidAmount),
    0,
  );

  // Calculate amounts for each status (for the progress bar)
  const paidAmount = quota.charges
    .filter((c) => c.status === "PAID")
    .reduce((sum, c) => sum + Number(c.paidAmount), 0);

  const partialAmount = quota.charges
    .filter((c) => c.status === "PARTIAL")
    .reduce((sum, c) => sum + Number(c.paidAmount), 0);

  const pendingCharges = quota.charges.filter(
    (c) => c.status === "PENDING",
  ).length;
  const overdueCharges = quota.charges.filter(
    (c) => c.status === "OVERDUE",
  ).length;
  const paidCharges = quota.charges.filter((c) => c.status === "PAID").length;
  const partialCharges = quota.charges.filter(
    (c) => c.status === "PARTIAL",
  ).length;

  const collectedPercentage =
    totalAmount > 0 ? Math.round((totalPaid / totalAmount) * 100) : 0;

  // ---------------------------------------------------------------------------
  // Derived display values
  // ---------------------------------------------------------------------------

  const typeLabel: Record<QuotaType, string> = {
    ORDINARY: tTypes("ORDINARY"),
    EXTRAORDINARY: tTypes("EXTRAORDINARY"),
    RESERVE_FUND: tTypes("RESERVE_FUND"),
  };

  const methodLabel: Record<DistributionMethod, string> = {
    BY_PERMILAGE: tMethods("BY_PERMILAGE"),
    EQUAL: tMethods("EQUAL"),
    CUSTOM: tMethods("CUSTOM"),
  };

  const dueDateString = new Date(quota.dueDate).toLocaleDateString("pt-PT");
  const subtitle = `${typeLabel[quota.type]} • ${methodLabel[quota.distributionMethod]} • ${t("due")}: ${dueDateString}`;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      {/* Page Header */}
      <PageHeader
        title={quota.description}
        description={subtitle}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled>
              <Pencil size={14} className="mr-1.5" />
              {t("editButton")}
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
                <DropdownMenuItem
                  className="text-status-danger focus:text-status-danger"
                  onClick={() => setDeleteOpen(true)}
                  disabled={hasPayments}
                >
                  <Trash2 size={14} className="mr-2" />
                  {t("deleteButton")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Collection Progress Bar */}
      <div className="mt-6 space-y-2">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-medium">{t("progress.collected")}</h3>
          <span className="text-sm font-medium">
            {formatCurrency(totalPaid)} {t("progress.of")}{" "}
            {formatCurrency(totalAmount)}
          </span>
        </div>
        <div
          className="flex h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={collectedPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${collectedPercentage}% collected`}
        >
          {/* Paid segment */}
          {quota.charges.filter((c) => c.status === "PAID").length > 0 && (
            <div
              className="bg-status-success"
              style={{
                width: `${paidCharges > 0 ? (paidAmount / totalAmount) * 100 : 0}%`,
              }}
            />
          )}
          {/* Partial segment */}
          {quota.charges.filter((c) => c.status === "PARTIAL").length > 0 && (
            <div
              className="bg-status-warning"
              style={{
                width: `${partialCharges > 0 ? (partialAmount / totalAmount) * 100 : 0}%`,
              }}
            />
          )}
          {/* Pending + Overdue segment */}
          {(pendingCharges > 0 || overdueCharges > 0) && (
            <div
              className="bg-status-danger"
              style={{
                width: `${((pendingCharges + overdueCharges) / quota.charges.length) * 100}%`,
              }}
            />
          )}
        </div>
      </div>

      {/* Summary Stats */}
      <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{collectedPercentage}%</div>
            <p className="text-sm text-muted-foreground mt-1">
              {t("progress.percentage")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{paidCharges}</div>
            <p className="text-sm text-muted-foreground mt-1">
              {t("progress.paid")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{pendingCharges}</div>
            <p className="text-sm text-muted-foreground mt-1">
              {t("progress.pending")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{overdueCharges}</div>
            <p className="text-sm text-muted-foreground mt-1">
              {t("progress.overdue")}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charges Table */}
      <div className="mt-6 flex-1">
        <Card>
          <CardHeader>
            <CardTitle>{t("charges.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            {quota.charges.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-muted-foreground text-sm">{t("empty")}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("charges.unit")}</TableHead>
                      <TableHead>{t("charges.owner")}</TableHead>
                      <TableHead>{t("charges.kind")}</TableHead>
                      <TableHead className="text-right">
                        {t("charges.amountDue")}
                      </TableHead>
                      <TableHead className="text-right">
                        {t("charges.amountPaid")}
                      </TableHead>
                      <TableHead>{t("charges.status")}</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quota.charges.map((charge) => (
                      <TableRow key={charge.id} id={`charge-${charge.id}`}>
                        <TableCell className="font-medium">
                          {charge.unit.identifier}
                        </TableCell>
                        <TableCell>
                          {charge.unit.currentOwner?.name || "—"}
                        </TableCell>
                        <TableCell>
                          <KindBadge kind={charge.kind} />
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(charge.amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(charge.paidAmount)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={charge.status} size="sm" />
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreHorizontal size={16} />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem disabled>
                                {t("actions.registerPayment")}
                              </DropdownMenuItem>
                              <DropdownMenuItem disabled>
                                {t("actions.viewDetails")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Penalty Charges Section */}
      {(() => {
        const penaltyCharges = relatedCharges.filter(
          (c) => c.kind === "PENALTY",
        );
        return (
          <div className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("penaltyCharges.title")}</CardTitle>
              </CardHeader>
              <CardContent>
                {penaltyCharges.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-muted-foreground text-sm">
                      {t("penaltyCharges.empty")}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("penaltyCharges.unit")}</TableHead>
                          <TableHead>{t("penaltyCharges.owner")}</TableHead>
                          <TableHead>
                            {t("penaltyCharges.parentCharge")}
                          </TableHead>
                          <TableHead className="text-right">
                            {t("penaltyCharges.amount")}
                          </TableHead>
                          <TableHead>{t("penaltyCharges.createdAt")}</TableHead>
                          <TableHead>{t("penaltyCharges.status")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {penaltyCharges.map((charge) => {
                          const parentCharge = quota.charges.find(
                            (c) => c.id === charge.parentChargeId,
                          );
                          return (
                            <TableRow key={charge.id}>
                              <TableCell className="font-medium">
                                {charge.unit.identifier}
                              </TableCell>
                              <TableCell>
                                {charge.unit.currentOwner?.name || "—"}
                              </TableCell>
                              <TableCell>
                                {parentCharge ? (
                                  <button
                                    onClick={() =>
                                      document
                                        .getElementById(
                                          `charge-${parentCharge.id}`,
                                        )
                                        ?.scrollIntoView({ behavior: "smooth" })
                                    }
                                    className="text-sm text-primary underline underline-offset-2 hover:no-underline"
                                  >
                                    {parentCharge.unit.identifier} —{" "}
                                    {formatCurrency(parentCharge.amount)}
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="text-right font-medium text-status-danger">
                                {formatCurrency(charge.amount)}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {new Date(charge.createdAt).toLocaleDateString(
                                  "pt-PT",
                                )}
                              </TableCell>
                              <TableCell>
                                <StatusBadge
                                  status={charge.status as StatusType}
                                  size="sm"
                                />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {/* Adjustments Section */}
      {(() => {
        const adjustmentCharges = relatedCharges.filter(
          (c) => c.kind === "ADJUSTMENT",
        );
        return (
          <div className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("adjustments.title")}</CardTitle>
              </CardHeader>
              <CardContent>
                {adjustmentCharges.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-muted-foreground text-sm">
                      {t("adjustments.empty")}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("adjustments.unit")}</TableHead>
                          <TableHead>{t("adjustments.owner")}</TableHead>
                          <TableHead>{t("adjustments.parentCharge")}</TableHead>
                          <TableHead className="text-right">
                            {t("adjustments.amount")}
                          </TableHead>
                          <TableHead>{t("adjustments.createdAt")}</TableHead>
                          <TableHead>{t("adjustments.status")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {adjustmentCharges.map((charge) => {
                          const parentCharge = quota.charges.find(
                            (c) => c.id === charge.parentChargeId,
                          );
                          return (
                            <TableRow key={charge.id}>
                              <TableCell className="font-medium">
                                {charge.unit.identifier}
                              </TableCell>
                              <TableCell>
                                {charge.unit.currentOwner?.name || "—"}
                              </TableCell>
                              <TableCell>
                                {parentCharge ? (
                                  <span className="text-sm text-muted-foreground">
                                    {parentCharge.unit.identifier} —{" "}
                                    {formatCurrency(parentCharge.amount)}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatCurrency(charge.amount)}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {new Date(charge.createdAt).toLocaleDateString(
                                  "pt-PT",
                                )}
                              </TableCell>
                              <TableCell>
                                <StatusBadge
                                  status={charge.status as StatusType}
                                  size="sm"
                                />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("deleteDialog.title")}
        description={t("deleteDialog.description")}
        confirmLabel={t("deleteButton")}
        onConfirm={handleDelete}
        isLoading={deleteLoading}
      />
    </div>
  );
}
