"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { UnitType } from "@prisma/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createUnitAction, updateUnitAction } from "@/app/[locale]/(admin)/units/actions";
import type { ActionResult } from "@/app/[locale]/(admin)/units/actions";

interface AvailableUser {
  id: string;
  name: string | null;
  email: string;
}

interface Unit {
  id: string;
  identifier: string;
  type: UnitType;
  floor?: string | null;
  permilage: number;
  area?: number | null;
  currentOwnerId?: string | null;
  condominiumId: string;
}

interface UnitFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  unit?: Unit;
  condominiumId: string;
  availableUsers: AvailableUser[];
  currentPermilageTotal: number;
}

export default function UnitFormDialog({
  open,
  onOpenChange,
  mode,
  unit,
  condominiumId,
  availableUsers,
  currentPermilageTotal,
}: UnitFormDialogProps) {
  const t = useTranslations("units.form");
  const tTypes = useTranslations("units.types");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    identifier: unit?.identifier || "",
    type: unit?.type || "APARTMENT",
    floor: unit?.floor || "",
    permilage: unit?.permilage != null ? String(unit.permilage) : "",
    area: unit?.area != null ? String(unit.area) : "",
    currentOwnerId: unit?.currentOwnerId || "",
  });

  // Re-sync form data whenever the dialog opens or the unit changes
  useEffect(() => {
    if (open) {
      setFormData({
        identifier: unit?.identifier || "",
        type: unit?.type || "APARTMENT",
        floor: unit?.floor || "",
        permilage: unit?.permilage != null ? String(unit.permilage) : "",
        area: unit?.area != null ? String(unit.area) : "",
        currentOwnerId: unit?.currentOwnerId || "",
      });
      setError(null);
    }
  }, [open, unit]);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const handleNumericInput = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow empty, digits, and a single decimal point
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      handleChange(field, raw);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const basePayload = {
        identifier: formData.identifier,
        type: formData.type as UnitType,
        floor: formData.floor || null,
        permilage: parseFloat(formData.permilage) || 0,
        area: formData.area ? parseFloat(formData.area) : null,
        currentOwnerId: formData.currentOwnerId || null,
        isActive: true,
      };

      let result: ActionResult<{ unitId: string }>;

      if (mode === "create") {
        const createPayload = {
          ...basePayload,
          condominiumId,
        };
        result = await createUnitAction(createPayload);
      } else {
        result = await updateUnitAction(unit!.id, basePayload);
      }

      if (result.success) {
        onOpenChange(false);
        setFormData({
          identifier: "",
          type: "APARTMENT",
          floor: "",
          permilage: "",
          area: "",
          currentOwnerId: "",
        });
      } else {
        setError(result.error);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "An error occurred";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const unitTypeLabels: Record<UnitType, string> = {
    APARTMENT: tTypes("apartment"),
    SHOP: tTypes("shop"),
    GARAGE: tTypes("garage"),
    STORAGE: tTypes("storage"),
  };

  const permilageWarning =
    currentPermilageTotal + (parseFloat(formData.permilage) || 0) > 1000
      ? t("permilageWarning")
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? t("dialogTitle.create") : t("dialogTitle.edit")}
          </DialogTitle>
        </DialogHeader>

        <form id="unitForm" onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-status-danger/10 border border-status-danger/20">
              <p className="text-sm text-status-danger font-medium">{error}</p>
            </div>
          )}

          {/* Identifier */}
          <div>
            <label htmlFor="identifier" className="block text-sm font-medium mb-1.5">
              {t("fields.identifier")} <span className="text-status-danger">*</span>
            </label>
            <Input
              id="identifier"
              name="identifier"
              value={formData.identifier}
              onChange={(e) => handleChange("identifier", e.target.value)}
              placeholder={t("placeholders.identifier")}
              required
            />
          </div>

          {/* Type */}
          <div>
            <label htmlFor="type" className="block text-sm font-medium mb-1.5">
              {t("fields.type")} <span className="text-status-danger">*</span>
            </label>
            <Select value={formData.type} onValueChange={(value) => handleChange("type", value)}>
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(unitTypeLabels).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Floor */}
          <div>
            <label htmlFor="floor" className="block text-sm font-medium mb-1.5">
              {t("fields.floor")}
            </label>
            <Input
              id="floor"
              name="floor"
              value={formData.floor}
              onChange={(e) => handleChange("floor", e.target.value)}
              placeholder={t("placeholders.floor")}
            />
          </div>

          {/* Permilage */}
          <div>
            <label htmlFor="permilage" className="block text-sm font-medium mb-1.5">
              {t("fields.permilage")} <span className="text-status-danger">*</span>
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="permilage"
                name="permilage"
                type="number"
                step="1"
                min="0"
                max="1000"
                value={formData.permilage}
                onChange={(e) => handleChange("permilage", e.target.value)}
                placeholder="0"
                required
                className="flex-1"
              />
              <span className="text-sm text-muted-foreground">/ 1000</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t("currentTotal")}: {currentPermilageTotal + (parseFloat(formData.permilage) || 0)}‰
            </p>
            {permilageWarning && (
              <p className="text-xs text-amber-600 mt-1">{permilageWarning}</p>
            )}
          </div>

          {/* Area */}
          <div>
            <label htmlFor="area" className="block text-sm font-medium mb-1.5">
              {t("fields.area")}
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="area"
                name="area"
                type="number"
                step="0.01"
                min="0"
                value={formData.area}
                onChange={(e) => handleChange("area", e.target.value)}
                placeholder="0"
                className="flex-1"
              />
              <span className="text-sm text-muted-foreground">m²</span>
            </div>
          </div>

          {/* Owner */}
          <div>
            <label className="block text-sm font-medium mb-1.5">
              {t("fields.owner")}
            </label>
            <Select
              value={formData.currentOwnerId || ""}
              onValueChange={(v) => handleChange("currentOwnerId", v)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("placeholders.owner")} />
              </SelectTrigger>
              <SelectContent>
                {availableUsers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name || u.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </form>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            disabled={isLoading}
            form="unitForm"
            className="disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("submitting")}
              </>
            ) : (
              t(mode === "edit" ? "update" : "create")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
