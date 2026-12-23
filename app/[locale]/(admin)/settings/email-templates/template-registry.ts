/**
 * Registry of all available email templates with their components and metadata.
 * Used to dynamically render previews in the admin email preview page.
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
    label: { pt: "Recibo de Pagamento", en: "Payment Receipt" },
    previewProps: PaymentReceipt.PreviewProps,
  },
  PaymentReminder: {
    component: PaymentReminder,
    label: {
      pt: "Aviso de Pagamento Atrasado",
      en: "Payment Reminder (Overdue)",
    },
    previewProps: PaymentReminder.PreviewProps,
  },
  Announcement: {
    component: Announcement,
    label: { pt: "Anúncio Geral", en: "General Announcement" },
    previewProps: Announcement.PreviewProps,
  },
  TicketNew: {
    component: TicketNew,
    label: { pt: "Novo Ticket de Suporte", en: "New Ticket Notification" },
    previewProps: TicketNew.PreviewProps,
  },
  TicketUpdate: {
    component: TicketUpdate,
    label: { pt: "Atualização de Ticket", en: "Ticket Status Update" },
    previewProps: TicketUpdate.PreviewProps,
  },
  Welcome: {
    component: Welcome,
    label: { pt: "Boas-vindas / Ativação", en: "Welcome / Account Activation" },
    previewProps: Welcome.PreviewProps,
  },
  MonthlySummary: {
    component: MonthlySummary,
    label: { pt: "Resumo Mensal", en: "Monthly Summary" },
    previewProps: MonthlySummary.PreviewProps,
  },
  AnnualBudgetActivation: {
    component: AnnualBudgetActivation,
    label: {
      pt: "Ativação do Orçamento Anual",
      en: "Annual Budget Activation",
    },
    previewProps: AnnualBudgetActivation.PreviewProps,
  },
  MidYearRevision: {
    component: MidYearRevision,
    label: {
      pt: "Revisão Orçamentária Mid-Year",
      en: "Mid-Year Budget Revision",
    },
    previewProps: MidYearRevision.PreviewProps,
  },
  PenaltyApplied: {
    component: PenaltyApplied,
    label: { pt: "Penalidade Aplicada", en: "Penalty Applied" },
    previewProps: PenaltyApplied.PreviewProps,
  },
  CreditApplied: {
    component: CreditApplied,
    label: { pt: "Crédito Aplicado", en: "Credit Applied" },
    previewProps: CreditApplied.PreviewProps,
  },
} as const;

export const TEMPLATE_LIST = Object.keys(TEMPLATE_REGISTRY) as EmailTemplate[];
