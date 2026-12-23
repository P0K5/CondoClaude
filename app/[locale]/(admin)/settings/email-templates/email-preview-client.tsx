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

export function EmailPreviewClient() {
  const t = useTranslations("settings.emailTemplates");
  const [selectedTemplate, setSelectedTemplate] =
    useState<EmailTemplate>("PaymentReceipt");
  const [previewLocale, setPreviewLocale] = useState<"pt" | "en">("pt");
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>("desktop");
  const [midYearVariant, setMidYearVariant] =
    useState<MidYearRevisionVariant>("MORE_OWED");

  const template = TEMPLATE_REGISTRY[selectedTemplate];
  const Component = template.component;

  // Get the preview props and adjust locale
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let previewProps: any = {
    ...template.previewProps,
    locale: previewLocale,
  };

  // Special handling for MidYearRevision to allow variant selection
  if (selectedTemplate === "MidYearRevision" && "variant" in previewProps) {
    previewProps = {
      ...previewProps,
      variant: midYearVariant,
    };
  }

  const widthClass = previewWidth === "mobile" ? "max-w-sm" : "max-w-2xl";
  const containerWidth = previewWidth === "mobile" ? 375 : 600;

  // Type assertion: we know at runtime that previewProps matches Component's requirements
  // based on selectedTemplate, but TypeScript can't prove this statically
  const renderPreview = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return <Component {...(previewProps as any)} />;
  };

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
                setSelectedTemplate(value as EmailTemplate);
                // Reset variant when switching templates
                setMidYearVariant("MORE_OWED");
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATE_LIST.map((tmpl) => (
                  <SelectItem key={tmpl} value={tmpl}>
                    {TEMPLATE_REGISTRY[tmpl].label[previewLocale]}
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
                onClick={() =>
                  setMidYearVariant("MORE_OWED" as MidYearRevisionVariant)
                }
              >
                {t("variantMoreOwed")}
              </Button>
              <Button
                variant={midYearVariant === "CREDIT" ? "default" : "outline"}
                size="sm"
                onClick={() =>
                  setMidYearVariant("CREDIT" as MidYearRevisionVariant)
                }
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
