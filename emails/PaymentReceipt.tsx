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
import type { ReceiptLineItem } from "@/lib/receipt-line-items";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface PaymentReceiptProps {
  locale: EmailLocale;
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  receiptNumber: string;
  amount: string; // formatted, e.g. "€ 1.022,50"
  paymentMethod: string;
  paymentDate: string; // already formatted for display
  /** Pre-grouped, pre-sorted by `buildReceiptLineItems` — this component
   * only renders, it does not re-derive the Charge.kind grouping. */
  lineItems: ReceiptLineItem[];
  portalUrl: string;
}

// ---------------------------------------------------------------------------
// Group labels — docs/design/epic-7-email-system-templates.md §1
// ---------------------------------------------------------------------------

const GROUP_ORDER: ReceiptLineItem["kind"][] = [
  "BUDGET",
  "PENALTY",
  "ADJUSTMENT",
];

const groupLabels: Record<ReceiptLineItem["kind"], { pt: string; en: string }> =
  {
    BUDGET: { pt: "Quotas", en: "Fees" },
    PENALTY: { pt: "Penalidades", en: "Penalties" },
    ADJUSTMENT: { pt: "Ajustes", en: "Adjustments" },
  };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PaymentReceipt({
  locale,
  recipientName,
  condominiumName,
  condominiumAddress,
  receiptNumber,
  amount,
  paymentMethod,
  paymentDate,
  lineItems,
  portalUrl,
}: PaymentReceiptProps) {
  const previewText = t(locale, {
    pt: `O seu recibo ${receiptNumber} - ${amount}`,
    en: `Your receipt ${receiptNumber} - ${amount}`,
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
          pt: "O seu pagamento foi registado com sucesso.",
          en: "Your payment has been successfully registered.",
        })}
      </Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Text style={summaryRowStyle}>
              <strong>{t(locale, { pt: "Recibo", en: "Receipt" })}:</strong>{" "}
              {receiptNumber}
            </Text>
            <Text style={summaryRowStyle}>
              <strong>{t(locale, { pt: "Valor", en: "Amount" })}:</strong>{" "}
              {amount}
            </Text>
            <Text style={summaryRowStyle}>
              <strong>{t(locale, { pt: "Método", en: "Method" })}:</strong>{" "}
              {paymentMethod}
            </Text>
            <Text style={summaryRowStyle}>
              <strong>{t(locale, { pt: "Data", en: "Date" })}:</strong>{" "}
              {paymentDate}
            </Text>
          </Column>
        </Row>

        {GROUP_ORDER.filter((kind) =>
          lineItems.some((item) => item.kind === kind),
        ).map((kind) => (
          <Row key={kind}>
            <Column>
              <Hr style={groupHrStyle} />
              <Heading as="h3" style={groupHeadingStyle}>
                {t(locale, groupLabels[kind])}
              </Heading>
              {lineItems
                .filter((item) => item.kind === kind)
                .map((item, index) => (
                  <React.Fragment key={`${kind}-${index}`}>
                    <Row>
                      <Column>
                        <Text style={lineItemTextStyle}>• {item.label}</Text>
                      </Column>
                      <Column style={lineItemAmountCellStyle}>
                        <Text style={lineItemAmountTextStyle}>
                          {item.amount}
                        </Text>
                      </Column>
                    </Row>
                    {item.children?.map((child, childIndex) => (
                      <Row key={`${kind}-${index}-${childIndex}`}>
                        <Column>
                          <Text style={lineItemChildTextStyle}>
                            ↳ {child.label}
                          </Text>
                        </Column>
                        <Column style={lineItemAmountCellStyle}>
                          <Text style={lineItemChildAmountTextStyle}>
                            {child.amount}
                          </Text>
                        </Column>
                      </Row>
                    ))}
                  </React.Fragment>
                ))}
            </Column>
          </Row>
        ))}

        <Row>
          <Column>
            <Hr style={groupHrStyle} />
            <Text style={totalRowStyle}>
              <strong>
                {t(locale, { pt: "Total pago", en: "Total paid" })}:
              </strong>{" "}
              {amount}
            </Text>
          </Column>
        </Row>
      </Section>

      <Text style={attachmentStyle}>
        {t(locale, {
          pt: "O recibo em PDF encontra-se em anexo.",
          en: "The PDF receipt is attached.",
        })}
      </Text>

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver no Portal", en: "View in Portal" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props — acceptance criterion "Templates can be previewed".
PaymentReceipt.PreviewProps = {
  locale: "pt",
  recipientName: "João",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  receiptNumber: "REC-2026-047",
  amount: "€ 1.022,50",
  paymentMethod: "Transferência Bancária",
  paymentDate: "22/03/2026",
  lineItems: [
    {
      kind: "BUDGET",
      label: "Quota Ordinária — Março 2026",
      amount: "€ 450,00",
      children: [{ label: "Fundo de Reserva — Março 2026", amount: "€ 45,00" }],
    },
    {
      kind: "BUDGET",
      label: "Quota Ordinária — Abril 2026",
      amount: "€ 450,00",
      children: [{ label: "Fundo de Reserva — Abril 2026", amount: "€ 45,00" }],
    },
    {
      kind: "PENALTY",
      label: "Penalidade — atraso Fev 2026",
      amount: "€ 22,50",
    },
    {
      kind: "ADJUSTMENT",
      label: "Ajuste manual — correção quota",
      amount: "€ 10,00",
    },
  ],
  portalUrl: "https://app.condogest.pt/pt/financial/payments",
} satisfies PaymentReceiptProps;

export default PaymentReceipt;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const greetingStyle: React.CSSProperties = {
  fontWeight: 600,
};

const summaryRowStyle: React.CSSProperties = {
  margin: "0 0 8px 0",
  fontSize: "14px",
};

const groupHeadingStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 700,
  margin: "0 0 8px 0",
};

const groupHrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "12px 0",
};

// Table-based (Row/Column render actual <tr>/<td> via @react-email/components)
// rather than flexbox — Outlook's Word rendering engine doesn't support
// display: flex, so a flex-based label/amount split silently collapses
// there. See docs/design/epic-7-email-system-templates.md's accessibility
// notes and the issue's "table-based layouts" acceptance criterion.
const lineItemTextStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 4px 0",
};

const lineItemChildTextStyle: React.CSSProperties = {
  ...lineItemTextStyle,
  marginLeft: "16px",
  color: "#64748B",
};

const lineItemAmountCellStyle: React.CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
};

const lineItemAmountTextStyle: React.CSSProperties = {
  ...lineItemTextStyle,
  fontWeight: 600,
};

const lineItemChildAmountTextStyle: React.CSSProperties = {
  ...lineItemAmountTextStyle,
  color: "#64748B",
};

const totalRowStyle: React.CSSProperties = {
  fontSize: "16px",
  margin: 0,
};

const attachmentStyle: React.CSSProperties = {
  color: "#059669",
  fontSize: "14px",
  margin: "20px 0",
};
