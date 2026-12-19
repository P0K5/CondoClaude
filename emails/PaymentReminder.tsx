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

const hrStyle: React.CSSProperties = {
  borderColor: "#FDE68A",
  margin: "12px 0",
};

const totalRowStyle: React.CSSProperties = {
  fontSize: "16px",
  margin: 0,
};
