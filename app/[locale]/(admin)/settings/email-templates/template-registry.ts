/**
 * Registry of all available email templates with their components and metadata.
 * Used to dynamically render previews in the admin email preview page.
 *
 * Display labels live in messages/pt.json and messages/en.json under
 * settings.emailTemplates.templates.<key> (not here) so they go through the
 * usual check:i18n parity check — see EmailPreviewClient, which looks them
 * up via useTranslations.
 */

import { Announcement } from "@/emails/Announcement";
import { AnnualBudgetActivation } from "@/emails/AnnualBudgetActivation";
import { CreditApplied } from "@/emails/CreditApplied";
import { MidYearRevision } from "@/emails/MidYearRevision";
import { MonthlySummary } from "@/emails/MonthlySummary";
import { PaymentReceipt } from "@/emails/PaymentReceipt";
import { PaymentReminder } from "@/emails/PaymentReminder";
import { PenaltyApplied } from "@/emails/PenaltyApplied";
import { TicketNew } from "@/emails/TicketNew";
import { TicketUpdate } from "@/emails/TicketUpdate";
import { Welcome } from "@/emails/Welcome";

export type EmailTemplate =
  | "PaymentReceipt"
  | "PaymentReminder"
  | "Announcement"
  | "TicketNew"
  | "TicketUpdate"
  | "Welcome"
  | "MonthlySummary"
  | "AnnualBudgetActivation"
  | "MidYearRevision"
  | "PenaltyApplied"
  | "CreditApplied";

export const TEMPLATE_REGISTRY = {
  PaymentReceipt: {
    component: PaymentReceipt,
    previewProps: PaymentReceipt.PreviewProps,
  },
  PaymentReminder: {
    component: PaymentReminder,
    previewProps: PaymentReminder.PreviewProps,
  },
  Announcement: {
    component: Announcement,
    previewProps: Announcement.PreviewProps,
  },
  TicketNew: {
    component: TicketNew,
    previewProps: TicketNew.PreviewProps,
  },
  TicketUpdate: {
    component: TicketUpdate,
    previewProps: TicketUpdate.PreviewProps,
  },
  Welcome: {
    component: Welcome,
    previewProps: Welcome.PreviewProps,
  },
  MonthlySummary: {
    component: MonthlySummary,
    previewProps: MonthlySummary.PreviewProps,
  },
  AnnualBudgetActivation: {
    component: AnnualBudgetActivation,
    previewProps: AnnualBudgetActivation.PreviewProps,
  },
  MidYearRevision: {
    component: MidYearRevision,
    previewProps: MidYearRevision.PreviewProps,
  },
  PenaltyApplied: {
    component: PenaltyApplied,
    previewProps: PenaltyApplied.PreviewProps,
  },
  CreditApplied: {
    component: CreditApplied,
    previewProps: CreditApplied.PreviewProps,
  },
} as const;

export const TEMPLATE_LIST = Object.keys(TEMPLATE_REGISTRY) as EmailTemplate[];
