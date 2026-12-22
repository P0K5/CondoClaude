import * as React from "react";
import {
  Button,
  Column,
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

export interface PenaltyAppliedOriginalCharge {
  label: string;
  /** Formatted, e.g. "€ 450,00". */
  amount: string;
  /** Already formatted for display, e.g. "08/02/2026". */
  dueDate: string;
}

export interface PenaltyAppliedProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  originalCharge: PenaltyAppliedOriginalCharge;
  /** Formatted, e.g. "€ 22,50". */
  penaltyAmount: string;
  /** Formatted, e.g. "€ 472,50" (= outstanding original amount + penalty). */
  totalNowDue: string;
  portalUrl: string;
}

/**
 * Sent when the daily financial-sweep cron creates a `PENALTY` charge once
 * the condominium's grace period has elapsed — see
 * docs/design/epic-7-email-system-templates.md §10. Tone: factual, not
 * punitive — state what happened and what's now due, nothing more. No
 * warning/urgent iconography, deliberately: this is a routine, rules-based
 * consequence, not an escalation.
 */
export function PenaltyApplied({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  originalCharge,
  penaltyAmount,
  totalNowDue,
  portalUrl,
}: PenaltyAppliedProps) {
  const previewText = t(locale, {
    pt: `Penalidade por atraso aplicada — total agora devido ${totalNowDue}`,
    en: `Late-payment penalty applied — total now due ${totalNowDue}`,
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
          pt: "O prazo de carência para o pagamento abaixo terminou e foi aplicada uma penalidade por atraso, de acordo com o regulamento do condomínio.",
          en: "The grace period for the payment below has ended and a late-payment penalty has been applied, per the condominium's by-laws.",
        })}
      </Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Text style={sectionLabelStyle}>
              {t(locale, { pt: "Quota em atraso", en: "Overdue charge" })}:
            </Text>
          </Column>
        </Row>
        <Row>
          <Column>
            <Text style={chargeLineStyle}>{originalCharge.label}</Text>
          </Column>
          <Column style={amountCellStyle}>
            <Text style={chargeAmountStyle}>{originalCharge.amount}</Text>
          </Column>
        </Row>
        <Row>
          <Column>
            <Text style={dueDateStyle}>
              {t(locale, { pt: "Vencimento", en: "Due date" })}:{" "}
              {originalCharge.dueDate}
            </Text>
          </Column>
        </Row>

        <Row>
          <Column>
            <Text style={penaltyLabelStyle}>
              {t(locale, {
                pt: "Penalidade aplicada",
                en: "Penalty applied",
              })}
              :
            </Text>
          </Column>
          <Column style={amountCellStyle}>
            <Text style={penaltyAmountStyle}>{penaltyAmount}</Text>
          </Column>
        </Row>

        <Hr style={hrStyle} />
        <Row>
          <Column>
            <Text style={totalRowStyle}>
              <strong>
                {t(locale, { pt: "Total agora devido", en: "Total now due" })}:
              </strong>
            </Text>
          </Column>
          <Column style={amountCellStyle}>
            <Text style={totalRowStyle}>
              <strong>{totalNowDue}</strong>
            </Text>
          </Column>
        </Row>
      </Section>

      <Text>
        {t(locale, {
          pt: "Para evitar novas penalidades, regularize o pagamento o mais rapidamente possível.",
          en: "To avoid further penalties, please settle the payment as soon as possible.",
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
PenaltyApplied.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  originalCharge: {
    label: "Quota Ordinária — Fevereiro 2026",
    amount: "€ 450,00",
    dueDate: "08/02/2026",
  },
  penaltyAmount: "€ 22,50",
  totalNowDue: "€ 472,50",
  portalUrl: "https://app.condogest.pt/pt/financial/payments",
} satisfies PenaltyAppliedProps;

export default PenaltyApplied;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const greetingStyle: React.CSSProperties = { fontWeight: 600 };

const sectionLabelStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 600,
  margin: "0 0 8px 0",
};

// Table-based (Row/Column render actual <tr>/<td> via @react-email/components)
// rather than flexbox — Outlook's Word rendering engine doesn't support
// display: flex, so a flex-based label/amount split silently collapses
// there. See docs/design/epic-7-email-system-templates.md §10.
const chargeLineStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const dueDateStyle: React.CSSProperties = {
  fontSize: "13px",
  color: "#64748B",
  margin: "0 0 16px 0",
};

const amountCellStyle: React.CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
};

const chargeAmountStyle: React.CSSProperties = {
  ...chargeLineStyle,
  fontWeight: 600,
};

const penaltyLabelStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const penaltyAmountStyle: React.CSSProperties = {
  ...penaltyLabelStyle,
  fontWeight: 600,
};

const totalRowStyle: React.CSSProperties = {
  fontSize: "16px",
  margin: 0,
};

const hrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "12px 0",
};
