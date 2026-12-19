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

export interface MonthlySummaryProps {
  locale: EmailLocale;
  condominiumName: string;
  condominiumAddress?: string;
  month: string; // already localized month name, e.g. "Março" / "March"
  year: number;
  revenue: string;
  expenses: string;
  balance: string;
  collectionRate: number; // percentage, e.g. 72
  paidCount: number;
  totalCount: number;
  pendingCount: number;
  pendingAmount: string;
  overdueCount: number;
  overdueAmount: string;
  openTickets: number;
  resolvedTickets: number;
  reserveFund: string;
  reserveFundHealthy: boolean;
  dashboardUrl: string;
}

/**
 * Monthly financial/operations summary, sent to admins at the start of
 * each month — see docs/design/epic-7-email-system-templates.md §7.
 */
export function MonthlySummary({
  locale,
  condominiumName,
  condominiumAddress,
  month,
  year,
  revenue,
  expenses,
  balance,
  collectionRate,
  paidCount,
  totalCount,
  pendingCount,
  pendingAmount,
  overdueCount,
  overdueAmount,
  openTickets,
  resolvedTickets,
  reserveFund,
  reserveFundHealthy,
  dashboardUrl,
}: MonthlySummaryProps) {
  const title = t(locale, {
    pt: `Resumo Mensal — ${month} ${year}`,
    en: `Monthly Summary — ${month} ${year}`,
  });

  return (
    <EmailLayout
      locale={locale}
      previewText={title}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <Text style={titleStyle}>{title}</Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Text style={kpiStyle}>
              💰 {t(locale, { pt: "Receitas", en: "Revenue" })}:{" "}
              <strong>{revenue}</strong>
            </Text>
            <Text style={kpiStyle}>
              💸 {t(locale, { pt: "Despesas", en: "Expenses" })}:{" "}
              <strong>{expenses}</strong>
            </Text>
            <Text style={kpiStyle}>
              📊 {t(locale, { pt: "Saldo", en: "Balance" })}:{" "}
              <strong>{balance}</strong>
            </Text>

            <Hr style={hrStyle} />

            <Text style={kpiStyle}>
              ✅ {t(locale, { pt: "Quotas pagas", en: "Fees paid" })}:{" "}
              {collectionRate}% ({paidCount} {t(locale, { pt: "de", en: "of" })}{" "}
              {totalCount})
            </Text>
            <Text style={kpiStyle}>
              ⏳ {t(locale, { pt: "Pendentes", en: "Pending" })}: {pendingCount}{" "}
              {t(locale, { pt: "quotas", en: "fees" })} ({pendingAmount})
            </Text>
            <Text style={kpiStyle}>
              🔴 {t(locale, { pt: "Em atraso", en: "Overdue" })}: {overdueCount}{" "}
              {t(locale, { pt: "quotas", en: "fees" })} ({overdueAmount})
            </Text>

            <Hr style={hrStyle} />

            <Text style={kpiStyle}>
              🎫 {t(locale, { pt: "Ocorrências", en: "Tickets" })}:{" "}
              {openTickets} {t(locale, { pt: "abertas", en: "open" })},{" "}
              {resolvedTickets}{" "}
              {t(locale, { pt: "resolvidas", en: "resolved" })}
            </Text>
            <Text style={kpiStyle}>
              💰 {t(locale, { pt: "Fundo reserva", en: "Reserve fund" })}:{" "}
              {reserveFund}{" "}
              {reserveFundHealthy
                ? `(✅ ${t(locale, { pt: "acima do mínimo", en: "above minimum" })})`
                : `(⚠️ ${t(locale, { pt: "abaixo do mínimo", en: "below minimum" })})`}
            </Text>
          </Column>
        </Row>
      </Section>

      <Button href={dashboardUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver Dashboard", en: "View Dashboard" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
MonthlySummary.PreviewProps = {
  locale: "pt",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  month: "Março",
  year: 2026,
  revenue: "€ 9.200,00",
  expenses: "€ 3.400,00",
  balance: "€ 5.800,00",
  collectionRate: 72,
  paidCount: 26,
  totalCount: 36,
  pendingCount: 5,
  pendingAmount: "€ 2.100,00",
  overdueCount: 5,
  overdueAmount: "€ 1.500,00",
  openTickets: 4,
  resolvedTickets: 2,
  reserveFund: "€ 8.450,00",
  reserveFundHealthy: true,
  dashboardUrl: "https://app.condogest.pt/pt/admin/financial/reports",
} satisfies MonthlySummaryProps;

export default MonthlySummary;

const titleStyle: React.CSSProperties = {
  fontSize: "18px",
  fontWeight: 700,
  margin: "0 0 16px 0",
};

const kpiStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 8px 0",
};

const hrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "12px 0",
};
