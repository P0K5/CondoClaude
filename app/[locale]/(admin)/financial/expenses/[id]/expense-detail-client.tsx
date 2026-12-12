"use client";

import { useState } from "react";
import { useRouter } from "@/src/navigation";
import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { deleteExpenseAction } from "../actions";
import type { SerializedExpense } from "../actions";
import { EXPENSE_CATEGORY_CONFIG } from "../expenses-client";
import { FileText, Download, Edit, Trash2, X } from "lucide-react";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmt(v: string | number) {
  return Number(v).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-PT");
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
}

// ---------------------------------------------------------------------------
// Lightbox
// ---------------------------------------------------------------------------

function Lightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image preview: ${alt}`}
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      <div
        className="relative max-w-5xl max-h-screen p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
        />
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 bg-black/40 text-white hover:bg-black/60"
          onClick={onClose}
          aria-label="Close image preview"
          autoFocus
        >
          <X size={20} />
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ExpenseDetailClientProps {
  expense: SerializedExpense;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ExpenseDetailClient({ expense }: ExpenseDetailClientProps) {
  const t = useTranslations("expenses");
  const router = useRouter();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [lightboxAlt, setLightboxAlt] = useState("");

  const cfg =
    EXPENSE_CATEGORY_CONFIG[expense.category] ??
    EXPENSE_CATEGORY_CONFIG["OTHER"]!;
  const { Icon, colorClass } = cfg;

  const categoryLabels: Record<string, string> = {
    MAINTENANCE: t("categories.MAINTENANCE"),
    CLEANING: t("categories.CLEANING"),
    INSURANCE: t("categories.INSURANCE"),
    ELEVATOR: t("categories.ELEVATOR"),
    UTILITIES: t("categories.UTILITIES"),
    ADMIN: t("categories.ADMIN"),
    OTHER: t("categories.OTHER"),
  };
  const categoryLabel =
    categoryLabels[expense.category] ?? categoryLabels["OTHER"]!;

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteExpenseAction(expense.id);
      if (result.success) {
        router.push("/financial/expenses");
      } else {
        console.error("Delete failed:", result.error);
      }
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  const openLightbox = (url: string, alt: string) => {
    setLightboxSrc(url);
    setLightboxAlt(alt);
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-3xl mx-auto w-full">
      {/* Main card */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Icon size={20} className={colorClass} />
              <span className="font-semibold text-lg">{categoryLabel}</span>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  router.push(`/financial/expenses/${expense.id}/edit`)
                }
              >
                <Edit size={14} className="mr-1.5" />
                {t("detail.edit")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setShowDeleteDialog(true)}
              >
                <Trash2 size={14} className="mr-1.5" />
                {t("detail.delete")}
              </Button>
            </div>
          </div>

          <dl className="grid gap-y-4">
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.description")}
              </dt>
              <dd className="mt-0.5 font-medium">{expense.description}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.amount")}
              </dt>
              <dd className="mt-0.5 font-semibold text-lg tabular-nums">
                {fmt(expense.amount)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.date")}
              </dt>
              <dd className="mt-0.5">{formatDate(expense.date)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.supplier")}
              </dt>
              <dd className="mt-0.5">{expense.supplier ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.invoiceNumber")}
              </dt>
              <dd className="mt-0.5">{expense.invoiceNumber ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t("detail.registeredBy")}
              </dt>
              <dd className="mt-0.5">
                {expense.registeredBy.name ?? expense.registeredBy.email},{" "}
                {formatDateTime(expense.createdAt)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Attachments */}
      {expense.attachments.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <h2 className="font-semibold mb-4">{t("detail.attachments")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {expense.attachments.map((att) => {
                const isImage = att.mimeType?.startsWith("image/") ?? false;
                return (
                  <div
                    key={att.id}
                    className="border rounded-md overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                  >
                    {isImage ? (
                      <button
                        type="button"
                        className="w-full"
                        onClick={() =>
                          openLightbox(att.url, att.filename ?? "attachment")
                        }
                        aria-label={`Preview ${att.filename}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={att.url}
                          alt={att.filename ?? "attachment"}
                          className="w-full h-32 object-cover"
                        />
                      </button>
                    ) : (
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center h-32 bg-secondary/30 hover:bg-secondary/50 transition-colors"
                        aria-label={`Open ${att.filename}`}
                      >
                        <FileText size={36} className="text-muted-foreground" />
                      </a>
                    )}
                    <div className="p-2 flex items-center justify-between gap-2 border-t bg-background">
                      <span className="text-xs truncate text-muted-foreground">
                        {att.filename ?? "attachment"}
                      </span>
                      <a
                        href={att.url}
                        download={att.filename ?? "attachment"}
                        className="shrink-0"
                        aria-label={`Download ${att.filename}`}
                      >
                        <Button variant="ghost" size="icon" className="h-7 w-7">
                          <Download size={13} />
                        </Button>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Lightbox */}
      {lightboxSrc && (
        <Lightbox
          src={lightboxSrc}
          alt={lightboxAlt}
          onClose={() => setLightboxSrc(null)}
        />
      )}

      {/* Delete dialog */}
      <ConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        title={t("detail.deleteTitle")}
        description={t("detail.deleteDescription", {
          name: expense.description,
        })}
        confirmLabel={t("detail.delete")}
        onConfirm={handleDelete}
        isLoading={isDeleting}
      />
    </div>
  );
}
