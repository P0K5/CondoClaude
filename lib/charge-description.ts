import type { ChargeKind } from "@prisma/client";

/**
 * Minimal shape `describeCharge` needs from a charge. `quota` is nullable —
 * per `prisma/schema.prisma`, penalty and adjustment charges may not belong
 * to a quota. `parentCharge` is the self-FK a penalty/adjustment charge may
 * use to reference the charge it derives from (e.g. the BUDGET charge a
 * PENALTY charge penalises).
 */
export interface ChargeForDescription {
  kind: ChargeKind;
  quota: { description: string } | null;
  parentCharge: { quota: { description: string } | null } | null;
}

/**
 * Translator scoped to the `payments.charge` message namespace. Deliberately
 * not `next-intl`'s own type — keeps this helper importable (and testable
 * with a stub `t`) from both server components/actions (`useTranslations` /
 * `getTranslations`) and plain Jest tests.
 */
export type ChargeDescriptionTranslator = (
  key: "penaltyOn" | "penalty" | "adjustment" | "other",
  values?: Record<string, string>,
) => string;

/**
 * Describe a charge for display.
 *
 * Returns the quota description when the charge has one (the normal BUDGET
 * case). Otherwise falls back to a kind-based generic label: a penalty names
 * the quota of the charge it penalises when that's resolvable, an adjustment
 * gets a generic label, and any other quota-less kind gets the most generic
 * fallback (forward-compat only — BUDGET always has a quota today).
 *
 * Used on every surface that renders a charge description (new-payment form,
 * payment detail "Charges Covered", receipt PDF, receipt email) so the same
 * charge reads the same way everywhere. See issue #263.
 */
export function describeCharge(
  charge: ChargeForDescription,
  t: ChargeDescriptionTranslator,
): string {
  if (charge.quota) {
    return charge.quota.description;
  }

  if (charge.kind === "PENALTY") {
    const parentQuotaDescription = charge.parentCharge?.quota?.description;
    return parentQuotaDescription
      ? t("penaltyOn", { quota: parentQuotaDescription })
      : t("penalty");
  }

  if (charge.kind === "ADJUSTMENT") {
    return t("adjustment");
  }

  return t("other");
}
