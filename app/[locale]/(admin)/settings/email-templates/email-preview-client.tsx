"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TEMPLATE_REGISTRY,
  TEMPLATE_LIST,
  EmailTemplate,
} from "./template-registry";
import { type MidYearRevisionVariant } from "@/emails/MidYearRevision";

type PreviewWidth = "mobile" | "desktop";

function isEmailTemplate(value: string): value is EmailTemplate {
  return (TEMPLATE_LIST as string[]).includes(value);
}

type Renderer = (
  locale: "pt" | "en",
  midYearVariant: MidYearRevisionVariant,
) => React.ReactElement;

// Each entry is written against TEMPLATE_REGISTRY's own literal key, not a
// union-typed variable — that's what lets TypeScript correlate each
// component with its own previewProps shape with zero `any`/casts.
// Indexing TEMPLATE_REGISTRY[selectedTemplate] directly in JSX loses that
// correlation, since `selectedTemplate: EmailTemplate` is a union: the
// resulting Component would be typed as the union of all 11 components,
// which JSX then requires props satisfying the *intersection* of all 11
// prop types — something no single template's previewProps can satisfy.
const RENDERERS: Record<EmailTemplate, Renderer> = {
  PaymentReceipt: (locale) => (
    <TEMPLATE_REGISTRY.PaymentReceipt.component
      {...TEMPLATE_REGISTRY.PaymentReceipt.previewProps}
      locale={locale}
    />
  ),
  PaymentReminder: (locale) => (
    <TEMPLATE_REGISTRY.PaymentReminder.component
      {...TEMPLATE_REGISTRY.PaymentReminder.previewProps}
      locale={locale}
    />
  ),
  Announcement: (locale) => (
    <TEMPLATE_REGISTRY.Announcement.component
      {...TEMPLATE_REGISTRY.Announcement.previewProps}
      locale={locale}
    />
  ),
  TicketNew: (locale) => (
    <TEMPLATE_REGISTRY.TicketNew.component
      {...TEMPLATE_REGISTRY.TicketNew.previewProps}
      locale={locale}
    />
  ),
  TicketUpdate: (locale) => (
    <TEMPLATE_REGISTRY.TicketUpdate.component
      {...TEMPLATE_REGISTRY.TicketUpdate.previewProps}
      locale={locale}
    />
  ),
  // Welcome takes no `locale` prop at all — it's always bilingual (PT+EN
  // in the same email), by design, since the recipient's locale is
  // unknown at invite time. See the inline note rendered below when it's
  // selected.
  Welcome: () => (
    <TEMPLATE_REGISTRY.Welcome.component
      {...TEMPLATE_REGISTRY.Welcome.previewProps}
    />
  ),
  MonthlySummary: (locale) => (
    <TEMPLATE_REGISTRY.MonthlySummary.component
      {...TEMPLATE_REGISTRY.MonthlySummary.previewProps}
      locale={locale}
    />
  ),
  AnnualBudgetActivation: (locale) => (
    <TEMPLATE_REGISTRY.AnnualBudgetActivation.component
      {...TEMPLATE_REGISTRY.AnnualBudgetActivation.previewProps}
      locale={locale}
    />
  ),
  MidYearRevision: (locale, midYearVariant) => (
    <TEMPLATE_REGISTRY.MidYearRevision.component
      {...TEMPLATE_REGISTRY.MidYearRevision.previewProps}
      locale={locale}
      variant={midYearVariant}
    />
  ),
  PenaltyApplied: (locale) => (
    <TEMPLATE_REGISTRY.PenaltyApplied.component
      {...TEMPLATE_REGISTRY.PenaltyApplied.previewProps}
      locale={locale}
    />
  ),
  CreditApplied: (locale) => (
    <TEMPLATE_REGISTRY.CreditApplied.component
      {...TEMPLATE_REGISTRY.CreditApplied.previewProps}
      locale={locale}
    />
  ),
};

export function EmailPreviewClient() {
  const t = useTranslations("settings.emailTemplates");
  const [selectedTemplate, setSelectedTemplate] =
    useState<EmailTemplate>("PaymentReceipt");
  const [previewLocale, setPreviewLocale] = useState<"pt" | "en">("pt");
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>("desktop");
  const [midYearVariant, setMidYearVariant] =
    useState<MidYearRevisionVariant>("MORE_OWED");

  const widthClass = previewWidth === "mobile" ? "max-w-sm" : "max-w-2xl";
  const containerWidth = previewWidth === "mobile" ? 375 : 600;

  const renderPreview = () =>
    RENDERERS[selectedTemplate](previewLocale, midYearVariant);

  return (
    <div className="flex flex-col h-full gap-6">
      {/* Controls */}
      <div className="space-y-4">
        {/* Template Selector and Language Toggle */}
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <div className="flex-1">
            <label className="block text-sm font-medium mb-2">
              {t("templateLabel")}
            </label>
            <Select
              value={selectedTemplate}
              onValueChange={(value) => {
                // Select's onValueChange is typed string — narrow with a
                // real type guard rather than casting, since the value is
                // technically-unvalidated input even though in practice
                // every SelectItem's value comes from TEMPLATE_LIST.
                if (isEmailTemplate(value)) {
                  setSelectedTemplate(value);
                  // Reset variant when switching templates
                  setMidYearVariant("MORE_OWED");
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATE_LIST.map((tmpl) => (
                  <SelectItem key={tmpl} value={tmpl}>
                    {t(`templates.${tmpl}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <div className="flex items-center gap-2 border border-border rounded-md p-1">
              <button
                onClick={() => setPreviewLocale("pt")}
                className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                  previewLocale === "pt"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={previewLocale === "pt"}
              >
                PT
              </button>
              <span className="text-muted-foreground text-xs">|</span>
              <button
                onClick={() => setPreviewLocale("en")}
                className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                  previewLocale === "en"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-pressed={previewLocale === "en"}
              >
                EN
              </button>
            </div>
          </div>
        </div>

        {/* Welcome is always bilingual (PT+EN in the same email, by design —
            the recipient's locale isn't known yet at invite time), so the
            toggle above has no visible effect while it's selected. */}
        {selectedTemplate === "Welcome" && (
          <p className="text-sm text-muted-foreground">
            {t("welcomeAlwaysBilingualNote")}
          </p>
        )}

        {/* MidYearRevision Variant Selector */}
        {selectedTemplate === "MidYearRevision" && (
          <div className="flex gap-2">
            <label className="block text-sm font-medium">
              {t("variantLabel")}
            </label>
            <div className="flex gap-2">
              <Button
                variant={midYearVariant === "MORE_OWED" ? "default" : "outline"}
                size="sm"
                onClick={() => setMidYearVariant("MORE_OWED")}
              >
                {t("variantMoreOwed")}
              </Button>
              <Button
                variant={midYearVariant === "CREDIT" ? "default" : "outline"}
                size="sm"
                onClick={() => setMidYearVariant("CREDIT")}
              >
                {t("variantCredit")}
              </Button>
            </div>
          </div>
        )}

        {/* Preview Width Toggle */}
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium">{t("previewSizeLabel")}</span>
          <div className="flex gap-2">
            <Button
              variant={previewWidth === "mobile" ? "default" : "outline"}
              size="sm"
              onClick={() => setPreviewWidth("mobile")}
            >
              {t("previewSizeMobile")}
            </Button>
            <Button
              variant={previewWidth === "desktop" ? "default" : "outline"}
              size="sm"
              onClick={() => setPreviewWidth("desktop")}
            >
              {t("previewSizeDesktop")}
            </Button>
          </div>
        </div>
      </div>

      {/* Preview Container */}
      <div className="flex-1 overflow-auto bg-muted/50 rounded-lg p-6 flex items-start justify-center">
        <div
          className={`${widthClass} bg-white rounded-lg shadow-sm overflow-hidden`}
          style={{ width: `${containerWidth}px` }}
        >
          {renderPreview()}
        </div>
      </div>
    </div>
  );
}
