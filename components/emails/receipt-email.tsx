import React from 'react';
import {
  Html,
  Body,
  Container,
  Head,
  Heading,
  Section,
  Text,
  Link,
  Font,
  Preview,
} from '@react-email/components';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ReceiptEmailProps {
  locale: 'pt' | 'en';
  condominiumName: string;
  amount: string; // formatted, e.g. "450.00"
  paymentDate: string; // formatted, e.g. "22/03/2026"
  receiptNumber: string; // e.g. "REC-2026-0001"
}

// ---------------------------------------------------------------------------
// Localized strings
// ---------------------------------------------------------------------------

const i18n = {
  pt: {
    greeting: 'Caro Proprietário,',
    intro: 'Confirmamos o recebimento do seu pagamento de condomínio.',
    paymentInfo: 'Dados do Pagamento:',
    amount: 'Montante:',
    date: 'Data:',
    receipt: 'Recibo:',
    pdfAttached: 'O recibo em PDF está anexado a este email.',
    footer: 'Obrigado pelo seu pagamento. Se tiver dúvidas, contacte a administração.',
    signature: 'Condomínio',
  },
  en: {
    greeting: 'Dear Property Owner,',
    intro: 'We confirm receipt of your condominium payment.',
    paymentInfo: 'Payment Details:',
    amount: 'Amount:',
    date: 'Date:',
    receipt: 'Receipt:',
    pdfAttached: 'The PDF receipt is attached to this email.',
    footer: 'Thank you for your payment. If you have any questions, please contact the administration.',
    signature: 'Condominium',
  },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ReceiptEmail({
  locale = 'pt',
  condominiumName,
  amount,
  paymentDate,
  receiptNumber,
}: ReceiptEmailProps) {
  const t = i18n[locale];
  const previewText =
    locale === 'pt'
      ? `Seu recibo ${receiptNumber} - €${amount}`
      : `Your receipt ${receiptNumber} - €${amount}`;

  return (
    <Html lang={locale}>
      <Head>
        <Font
          fontFamily="Helvetica"
          fallbackFontFamily="sans-serif"
          webFont={{
            url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap',
            format: 'woff2',
          }}
          fontWeight={400}
          fontStyle="normal"
        />
        <Preview>{previewText}</Preview>
      </Head>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          {/* Header */}
          <Section style={headerStyle}>
            <Heading style={condoNameStyle}>{condominiumName}</Heading>
            <Text style={receiptHeaderStyle}>
              {locale === 'pt' ? 'Recibo de Pagamento' : 'Payment Receipt'}
            </Text>
          </Section>

          {/* Main content */}
          <Section style={contentStyle}>
            <Text style={greetingStyle}>{t.greeting}</Text>

            <Text style={introStyle}>{t.intro}</Text>

            {/* Payment details box */}
            <Section style={detailsBoxStyle}>
              <Heading style={detailsHeadingStyle}>{t.paymentInfo}</Heading>

              <Section style={detailRowStyle}>
                <Text style={detailLabelStyle}>{t.amount}</Text>
                <Text style={detailValueStyle}>€{amount}</Text>
              </Section>

              <Section style={detailRowStyle}>
                <Text style={detailLabelStyle}>{t.date}</Text>
                <Text style={detailValueStyle}>{paymentDate}</Text>
              </Section>

              <Section style={detailRowStyle}>
                <Text style={detailLabelStyle}>{t.receipt}</Text>
                <Text style={detailValueStyle}>{receiptNumber}</Text>
              </Section>
            </Section>

            {/* Attachment info */}
            <Text style={attachmentStyle}>{t.pdfAttached}</Text>

            {/* Footer message */}
            <Text style={footerMessageStyle}>{t.footer}</Text>
          </Section>

          {/* Signature */}
          <Section style={signatureStyle}>
            <Text style={signatureTextStyle}>{t.signature}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const bodyStyle: React.CSSProperties = {
  fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  backgroundColor: '#f9fafb',
  padding: '20px',
};

const containerStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  borderRadius: '6px',
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
  maxWidth: '600px',
  margin: '0 auto',
  overflow: 'hidden',
};

const headerStyle: React.CSSProperties = {
  backgroundColor: '#1e3a5f',
  color: '#ffffff',
  padding: '40px 24px',
  textAlign: 'center' as const,
};

const condoNameStyle: React.CSSProperties = {
  fontSize: '24px',
  fontWeight: '700',
  margin: '0 0 12px 0',
  color: '#ffffff',
};

const receiptHeaderStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: '600',
  margin: '0',
  opacity: 0.9,
  color: '#ffffff',
};

const contentStyle: React.CSSProperties = {
  padding: '32px 24px',
};

const greetingStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: '600',
  margin: '0 0 16px 0',
  color: '#1f2937',
};

const introStyle: React.CSSProperties = {
  fontSize: '14px',
  lineHeight: '1.6',
  margin: '0 0 24px 0',
  color: '#4b5563',
};

const detailsBoxStyle: React.CSSProperties = {
  backgroundColor: '#f3f4f6',
  borderRadius: '6px',
  padding: '20px',
  margin: '24px 0',
};

const detailsHeadingStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: '700',
  margin: '0 0 16px 0',
  color: '#1f2937',
};

const detailRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  marginBottom: '12px',
};

const detailLabelStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#6b7280',
  margin: '0',
  fontWeight: '500',
};

const detailValueStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#1f2937',
  margin: '0',
  fontWeight: '600',
};

const attachmentStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#059669',
  margin: '20px 0 0 0',
  fontWeight: '500',
};

const footerMessageStyle: React.CSSProperties = {
  fontSize: '13px',
  lineHeight: '1.6',
  margin: '24px 0 0 0',
  color: '#6b7280',
  fontStyle: 'italic',
};

const signatureStyle: React.CSSProperties = {
  borderTop: '1px solid #e5e7eb',
  padding: '24px',
  backgroundColor: '#f9fafb',
  textAlign: 'center' as const,
};

const signatureTextStyle: React.CSSProperties = {
  fontSize: '13px',
  color: '#4b5563',
  margin: '0',
};
