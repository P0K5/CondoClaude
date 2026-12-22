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
  successBoxStyle,
  t,
} from "./components/EmailLayout";

export interface CreditAppliedChargeTarget {
  label: string;
  /** Already formatted for display, e.g. "Maio 2026". */
  period: string;
}

export interface CreditAppliedProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  /** Formatted, e.g. "€ 45,00". */
  creditAmountApplied: string;
  chargeAppliedTo: CreditAppliedChargeTarget;
  /** Formatted, e.g. "€ 15,00". Omit this prop entirely (rather than
   * passing "€ 0,00") when the remaining balance is zero — the "remaining
   * balance" line is then omitted too, per design spec §11. */
  remainingCreditBalance?: string;
  portalUrl: string;
}

/**
 * Sent when a `UnitCreditEntry` is automatically applied to pay down a
 * charge — see docs/design/epic-7-email-system-templates.md §11. Tone:
 * good news, the friendliest of the transactional emails (closer to
 * PaymentReceipt than PaymentReminder/PenaltyApplied).
 */
export function CreditApplied({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  creditAmountApplied,
  chargeAppliedTo,
  remainingCreditBalance,
  portalUrl,
}: CreditAppliedProps) {
  const previewText = t(locale, {
    pt: `Usámos o seu crédito para pagar ${chargeAppliedTo.label}`,
    en: `We used your credit to pay ${chargeAppliedTo.label}`,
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
          pt: "Boas notícias: usámos o seu saldo de crédito para pagar uma das suas quotas.",
          en: "Good news: we used your credit balance to pay one of your fees.",
        })}
      </Text>

      <Section style={successBoxStyle}>
        <Row>
          <Column>
            <Heading as="h3" style={boxHeadingStyle}>
              <span aria-hidden="true">✅</span>{" "}
              {t(locale, { pt: "Crédito aplicado", en: "Credit applied" })}
            </Heading>

            <Row>
              <Column>
                <Text style={fieldLabelStyle}>
                  {t(locale, { pt: "Valor aplicado", en: "Amount applied" })}:
                </Text>
              </Column>
              <Column style={amountCellStyle}>
                <Text style={fieldAmountStyle}>{creditAmountApplied}</Text>
              </Column>
            </Row>

            <Text style={fieldLabelStyle}>
              {t(locale, { pt: "Quota paga", en: "Fee paid" })}:
            </Text>
            <Text style={chargeTargetStyle}>
              {chargeAppliedTo.label} — {chargeAppliedTo.period}
            </Text>

            {remainingCreditBalance ? (
              <>
                <Hr style={hrStyle} />
                <Text style={fieldLabelStyle}>
                  {t(locale, {
                    pt: "Saldo de crédito restante",
                    en: "Remaining credit balance",
                  })}
                  :
                </Text>
                <Text style={remainingBalanceStyle}>
                  {remainingCreditBalance}
                </Text>
              </>
            ) : null}
          </Column>
        </Row>
      </Section>

      <Text>
        {t(locale, {
          pt: "Este saldo continuará a ser usado automaticamente nas próximas quotas.",
          en: "This balance will continue to be used automatically against your upcoming fees.",
        })}
      </Text>

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver no Portal", en: "View in Portal" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
CreditApplied.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  creditAmountApplied: "€ 45,00",
  chargeAppliedTo: { label: "Quota Ordinária", period: "Maio 2026" },
  remainingCreditBalance: "€ 15,00",
  portalUrl: "https://app.condogest.pt/pt/financial/payments",
} satisfies CreditAppliedProps;

export default CreditApplied;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const greetingStyle: React.CSSProperties = { fontWeight: 600 };

const boxHeadingStyle: React.CSSProperties = {
  fontSize: "15px",
  fontWeight: 700,
  margin: "0 0 12px 0",
};

// Table-based (Row/Column render actual <tr>/<td> via @react-email/components)
// rather than flexbox — Outlook's Word rendering engine doesn't support
// display: flex, so a flex-based label/amount split silently collapses
// there. See docs/design/epic-7-email-system-templates.md §11.
const fieldLabelStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const amountCellStyle: React.CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
};

const fieldAmountStyle: React.CSSProperties = {
  ...fieldLabelStyle,
  fontWeight: 600,
};

const chargeTargetStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 600,
  margin: "0 0 4px 0",
};

const remainingBalanceStyle: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 700,
  margin: 0,
};

const hrStyle: React.CSSProperties = {
  borderColor: "#A7F3D0",
  margin: "12px 0",
};
