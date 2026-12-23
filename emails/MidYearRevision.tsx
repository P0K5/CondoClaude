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
  warningBoxStyle,
} from "./components/EmailLayout";

export type MidYearRevisionVariant = "MORE_OWED" | "CREDIT";

export interface MidYearRevisionAffectedMonth {
  label: string;
  /** Unsigned magnitude, already formatted, e.g. "€ 25,00" — the component
   * adds the "+"/"−" sign based on `variant`, it does not re-derive it. */
  amount: string;
}

export interface MidYearRevisionProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  fiscalYear: number;
  revisionVersion: number;
  /** `MORE_OWED` corresponds to new `ADJUSTMENT` charges created per
   * affected month; `CREDIT` corresponds to a positive `UnitCreditEntry`
   * added to the unit's balance. A unit either owes more or receives a
   * credit, never both in the same email. */
  variant: MidYearRevisionVariant;
  affectedMonths: MidYearRevisionAffectedMonth[];
  totalAmount: string;
  portalUrl: string;
}

const variantCopy: Record<
  MidYearRevisionVariant,
  {
    icon: string;
    sign: string;
    boxStyle: React.CSSProperties;
    hrStyle: React.CSSProperties;
    intro: { pt: string; en: string };
    boxHeading: { pt: string; en: string };
    totalLabel: { pt: string; en: string };
    /** Rendered inside the box, directly under the total — only CREDIT has
     * one (design spec §9, Variant B). */
    insideBoxNote?: { pt: string; en: string };
    /** Rendered after the box, before the CTA — only MORE_OWED has one
     * (design spec §9, Variant A). */
    afterBoxNote?: { pt: string; en: string };
  }
> = {
  MORE_OWED: {
    icon: "⚠️",
    sign: "+ ",
    boxStyle: warningBoxStyle,
    hrStyle: { borderColor: "#FDE68A", margin: "12px 0" },
    intro: {
      pt: "O orçamento do condomínio foi revisto. Em consequência, foram geradas quotas de ajuste para a sua fração.",
      en: "The condominium's budget has been revised. As a result, adjustment charges were generated for your unit.",
    },
    boxHeading: {
      pt: "Ajuste ao orçamento",
      en: "Budget adjustment",
    },
    totalLabel: { pt: "Total adicional", en: "Additional total" },
    afterBoxNote: {
      pt: "Estas quotas de ajuste seguem as mesmas regras de pagamento e vencimento das restantes quotas.",
      en: "These adjustment charges follow the same payment and due-date rules as other fees.",
    },
  },
  CREDIT: {
    icon: "✅",
    sign: "− ",
    boxStyle: successBoxStyle,
    hrStyle: { borderColor: "#A7F3D0", margin: "12px 0" },
    intro: {
      pt: "O orçamento do condomínio foi revisto. Em consequência, foi atribuído um crédito à sua fração.",
      en: "The condominium's budget has been revised. As a result, a credit was applied to your unit.",
    },
    boxHeading: {
      pt: "Crédito atribuído",
      en: "Credit applied",
    },
    totalLabel: { pt: "Crédito total", en: "Total credit" },
    insideBoxNote: {
      pt: "Este valor será usado automaticamente para pagar as suas próximas quotas.",
      en: "This amount will be used automatically to pay your upcoming fees.",
    },
  },
};

/**
 * Sent when an admin revises an active budget mid-year — see
 * docs/design/epic-7-email-system-templates.md §9. Two distinct variants,
 * never both in the same email: `MORE_OWED` uses the same warning framing
 * as PaymentReminder, `CREDIT` the same friendly framing as CreditApplied.
 */
export function MidYearRevision({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  fiscalYear,
  // `revisionVersion` isn't rendered — the design mockups (§9) don't surface
  // it — but it stays a required prop so callers keep passing it; it's used
  // by the caller/email log for idempotency, not by this template.
  variant,
  affectedMonths,
  totalAmount,
  portalUrl,
}: MidYearRevisionProps) {
  const copy = variantCopy[variant];
  const previewText = t(locale, {
    pt: `Revisão do orçamento ${fiscalYear} — ${t(locale, copy.boxHeading)}`,
    en: `${fiscalYear} budget revision — ${t(locale, copy.boxHeading)}`,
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
      <Text>{t(locale, copy.intro)}</Text>

      <Section style={copy.boxStyle}>
        <Row>
          <Column>
            <Heading as="h3" style={boxHeadingStyle}>
              <span aria-hidden="true">{copy.icon}</span>{" "}
              {t(locale, copy.boxHeading)}
            </Heading>

            <Text style={subHeadingStyle}>
              {t(locale, { pt: "Meses afetados", en: "Affected months" })}:
            </Text>

            {affectedMonths.map((month, index) => (
              <Row key={index}>
                <Column>
                  <Text style={monthLineTextStyle}>• {month.label}</Text>
                </Column>
                <Column style={monthAmountCellStyle}>
                  <Text style={monthAmountTextStyle}>
                    {copy.sign}
                    {month.amount}
                  </Text>
                </Column>
              </Row>
            ))}

            <Hr style={copy.hrStyle} />
            <Row>
              <Column>
                <Text style={totalRowStyle}>
                  <strong>{t(locale, copy.totalLabel)}:</strong>
                </Text>
              </Column>
              <Column style={monthAmountCellStyle}>
                <Text style={totalRowStyle}>
                  <strong>{totalAmount}</strong>
                </Text>
              </Column>
            </Row>

            {copy.insideBoxNote ? (
              <Text style={footerNoteStyle}>
                {t(locale, copy.insideBoxNote)}
              </Text>
            ) : null}
          </Column>
        </Row>
      </Section>

      {copy.afterBoxNote ? <Text>{t(locale, copy.afterBoxNote)}</Text> : null}

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver detalhes", en: "View Details" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props — two previews, one per variant, picked by MidYearRevision.PreviewProps.
MidYearRevision.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  fiscalYear: 2026,
  revisionVersion: 2,
  variant: "MORE_OWED",
  affectedMonths: [
    { label: "Março 2026", amount: "€ 25,00" },
    { label: "Abril 2026", amount: "€ 25,00" },
  ],
  totalAmount: "€ 50,00",
  portalUrl: "https://app.condogest.pt/pt/financial/payments",
} satisfies MidYearRevisionProps;

export default MidYearRevision;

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
// there. See docs/design/epic-7-email-system-templates.md §9.
const monthLineTextStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const monthAmountCellStyle: React.CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
};

const monthAmountTextStyle: React.CSSProperties = {
  ...monthLineTextStyle,
  fontWeight: 600,
};

const totalRowStyle: React.CSSProperties = {
  fontSize: "16px",
  margin: 0,
};

const footerNoteStyle: React.CSSProperties = {
  fontSize: "13px",
  color: "#64748B",
  margin: "12px 0 0 0",
};
