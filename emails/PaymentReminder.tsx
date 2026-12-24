import * as React from "react";
import {
  Button,
  Column,
  Heading,
  Hr,
  Row,
  Section,
  Text,
} from "@react-email/components";
import {
  EmailLayout,
  type EmailLocale,
  ctaButtonStyle,
  infoBoxStyle,
  t,
} from "./components/EmailLayout";

export interface OverdueCharge {
  label: string;
  amount: string;
  daysOverdue: number;
  /** Whether a penalty may still be applied for this specific charge (see
   * `Quota.penaltyEnabled`, walked up for quota-less ADJUSTMENT charges —
   * services/charge-penalty.service.ts). Omit/false renders no penalty
   * language at all for that line, per issue #64's "Update (2026-12-18)":
   * never threaten a penalty where it doesn't apply. */
  penaltyEnabled?: boolean;
}

export interface PaymentReminderProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  overdueCharges: OverdueCharge[];
  totalOverdue: string;
  portalUrl: string;
}

/**
 * Overdue-payment reminder, sent by the overdue-reminders cron job.
 * Tone: firm but respectful — see docs/design/epic-7-email-system-templates.md §2.
 */
export function PaymentReminder({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  overdueCharges,
  totalOverdue,
  portalUrl,
}: PaymentReminderProps) {
  const previewText = t(locale, {
    pt: `Tem pagamentos em atraso — total ${totalOverdue}`,
    en: `You have overdue payments — total ${totalOverdue}`,
  });

  return (
    <EmailLayout
      locale={locale}
      previewText={previewText}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <Text style={greetingStyle}>
        {t(locale, {
          pt: `Olá ${recipientName},`,
          en: `Hello ${recipientName},`,
        })}
      </Text>
      <Text>
        {t(locale, {
          pt: "Tem pagamentos pendentes no condomínio.",
          en: "You have outstanding payments.",
        })}
      </Text>

      <Section style={warningBoxStyle}>
        <Row>
          <Column>
            <Heading as="h3" style={warningHeadingStyle}>
              ⚠️ {t(locale, { pt: "Valores em atraso", en: "Overdue amounts" })}
            </Heading>
            {overdueCharges.map((charge, index) => (
              <Text key={index} style={chargeLineStyle}>
                • {charge.label} <strong>{charge.amount}</strong>{" "}
                <span style={mutedStyle}>
                  (
                  {t(locale, {
                    pt: `${charge.daysOverdue} dias`,
                    en: `${charge.daysOverdue} days`,
                  })}
                  )
                </span>
                {charge.penaltyEnabled ? (
                  <span style={penaltyNoteStyle}>
                    {" — "}
                    {t(locale, {
                      pt: "sujeito a penalidade",
                      en: "subject to a penalty",
                    })}
                  </span>
                ) : null}
              </Text>
            ))}
            <Hr style={hrStyle} />
            <Text style={totalRowStyle}>
              <strong>
                {t(locale, { pt: "Total em atraso", en: "Total overdue" })}:
              </strong>{" "}
              {totalOverdue}
            </Text>
          </Column>
        </Row>
      </Section>

      <Text>
        {t(locale, {
          pt: "Por favor regularize os pagamentos em atraso.",
          en: "Please settle your outstanding payments.",
        })}
      </Text>

      {overdueCharges.some((charge) => charge.penaltyEnabled) ? (
        <Text style={mutedStyle}>
          {t(locale, {
            pt: "Os valores assinalados como “sujeito a penalidade” podem ter uma penalidade adicional aplicada caso o atraso se mantenha.",
            en: "Amounts marked “subject to a penalty” may have an additional penalty applied if the delay continues.",
          })}
        </Text>
      ) : null}

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver detalhes", en: "View Details" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
PaymentReminder.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  overdueCharges: [
    { label: "Quota Ordinária Mar 2026", amount: "€ 450,00", daysOverdue: 12 },
    { label: "Quota Ordinária Fev 2026", amount: "€ 450,00", daysOverdue: 42 },
  ],
  totalOverdue: "€ 900,00",
  portalUrl: "https://app.condogest.pt/pt/financial/payments",
} satisfies PaymentReminderProps;

export default PaymentReminder;

const greetingStyle: React.CSSProperties = { fontWeight: 600 };

const warningBoxStyle: React.CSSProperties = {
  ...infoBoxStyle,
  backgroundColor: "#FFFBEB",
  borderColor: "#FDE68A",
};

const warningHeadingStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 700,
  margin: "0 0 12px 0",
};

const chargeLineStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 6px 0",
};

const mutedStyle: React.CSSProperties = {
  color: "#64748B",
};

const penaltyNoteStyle: React.CSSProperties = {
  color: "#B45309",
  fontWeight: 600,
};

const hrStyle: React.CSSProperties = {
  borderColor: "#FDE68A",
  margin: "12px 0",
};

const totalRowStyle: React.CSSProperties = {
  fontSize: "16px",
  margin: 0,
};
