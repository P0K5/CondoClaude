import * as React from "react";
import {
  Button,
  Column,
  Heading,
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

export interface AnnualBudgetFeeLine {
  label: string;
  /** Formatted monthly amount, e.g. "€ 450,00". */
  monthlyAmount: string;
  /** Rendered indented under the ordinary fee line it belongs with, same
   * rule as the receipt's reserve-fund sub-lines — caller pre-sorts
   * `feeLines` so each reserve-fund entry directly follows its ordinary
   * sibling; this component only applies the indent, it does not re-derive
   * the pairing. */
  isReserveFund: boolean;
}

export interface AnnualBudgetActivationProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  fiscalYear: number;
  /** Already formatted for display, e.g. "1 de janeiro de 2026". */
  effectiveDate: string;
  feeLines: AnnualBudgetFeeLine[];
  installments: number;
  dueDayOfMonth: number;
  portalUrl: string;
}

/**
 * Sent to all owners when an admin activates an `AnnualBudget` — see
 * docs/design/epic-7-email-system-templates.md §8. Tone: informative,
 * neutral-to-positive (routine condo governance, not a warning).
 */
export function AnnualBudgetActivation({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  fiscalYear,
  effectiveDate,
  feeLines,
  installments,
  dueDayOfMonth,
  portalUrl,
}: AnnualBudgetActivationProps) {
  const previewText = t(locale, {
    pt: `O orçamento para o ano de ${fiscalYear} foi aprovado`,
    en: `The budget for ${fiscalYear} has been approved`,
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
          pt: `O orçamento para o ano de ${fiscalYear} foi aprovado e está em vigor a partir de ${effectiveDate}.`,
          en: `The budget for ${fiscalYear} has been approved and is in effect from ${effectiveDate}.`,
        })}
      </Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Heading as="h3" style={boxHeadingStyle}>
              <span aria-hidden="true">📅</span>{" "}
              {t(locale, {
                pt: `Orçamento ${fiscalYear} — em vigor`,
                en: `Budget ${fiscalYear} — active`,
              })}
            </Heading>

            <Text style={subHeadingStyle}>
              {t(locale, {
                pt: "Novas quotas mensais",
                en: "New monthly instalments",
              })}
              :
            </Text>

            {feeLines.map((line, index) => (
              <Row key={index}>
                <Column>
                  <Text
                    style={
                      line.isReserveFund
                        ? feeLineChildTextStyle
                        : feeLineTextStyle
                    }
                  >
                    {line.isReserveFund ? "↳ " : "• "}
                    {line.label}
                  </Text>
                </Column>
                <Column style={feeLineAmountCellStyle}>
                  <Text
                    style={
                      line.isReserveFund
                        ? feeLineChildAmountTextStyle
                        : feeLineAmountTextStyle
                    }
                  >
                    {line.monthlyAmount}
                    {t(locale, { pt: " / mês", en: " / mo" })}
                  </Text>
                </Column>
              </Row>
            ))}
          </Column>
        </Row>

        <Text style={installmentsTextStyle}>
          {t(locale, {
            pt: `${installments} prestações, com vencimento no dia ${dueDayOfMonth} de cada mês.`,
            en: `${installments} instalments, due on day ${dueDayOfMonth} of each month.`,
          })}
        </Text>
      </Section>

      <Text>
        {t(locale, {
          pt: "Pode consultar o orçamento completo no portal.",
          en: "You can view the full budget in the portal.",
        })}
      </Text>

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver Orçamento", en: "View Budget" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
AnnualBudgetActivation.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  fiscalYear: 2026,
  effectiveDate: "1 de janeiro de 2026",
  feeLines: [
    {
      label: "Quota Ordinária",
      monthlyAmount: "€ 450,00",
      isReserveFund: false,
    },
    {
      label: "Fundo de Reserva",
      monthlyAmount: "€ 45,00",
      isReserveFund: true,
    },
  ],
  installments: 12,
  dueDayOfMonth: 8,
  portalUrl: "https://app.condogest.pt/pt/financial/budget",
} satisfies AnnualBudgetActivationProps;

export default AnnualBudgetActivation;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const greetingStyle: React.CSSProperties = { fontWeight: 600 };

const boxHeadingStyle: React.CSSProperties = {
  fontSize: "15px",
  fontWeight: 700,
  margin: "0 0 12px 0",
};

const subHeadingStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 600,
  margin: "0 0 8px 0",
};

// Table-based (Row/Column render actual <tr>/<td> via @react-email/components)
// rather than flexbox — Outlook's Word rendering engine doesn't support
// display: flex, so a flex-based label/amount split silently collapses
// there. See docs/design/epic-7-email-system-templates.md §8.
const feeLineTextStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const feeLineChildTextStyle: React.CSSProperties = {
  ...feeLineTextStyle,
  marginLeft: "16px",
  color: "#64748B",
};

const feeLineAmountCellStyle: React.CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
};

const feeLineAmountTextStyle: React.CSSProperties = {
  ...feeLineTextStyle,
  fontWeight: 600,
};

const feeLineChildAmountTextStyle: React.CSSProperties = {
  ...feeLineAmountTextStyle,
  color: "#64748B",
};

const installmentsTextStyle: React.CSSProperties = {
  fontSize: "13px",
  color: "#64748B",
  margin: "16px 0 0 0",
};
