import * as React from "react";
import { Button, Column, Row, Section, Text } from "@react-email/components";
import {
  EmailLayout,
  type EmailLocale,
  ctaButtonStyle,
  infoBoxStyle,
  t,
} from "./components/EmailLayout";

export type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface TicketNewProps {
  locale: EmailLocale;
  condominiumName: string;
  condominiumAddress?: string;
  reporterName: string;
  unitIdentifier: string;
  ticketTitle: string;
  category: string;
  priority: TicketPriority;
  createdAt: string;
  ticketUrl: string;
}

const priorityDot: Record<
  TicketPriority,
  { color: string; labels: { pt: string; en: string } }
> = {
  LOW: { color: "#64748B", labels: { pt: "Baixa", en: "Low" } },
  MEDIUM: { color: "#0EA5E9", labels: { pt: "Média", en: "Medium" } },
  HIGH: { color: "#F59E0B", labels: { pt: "Alta", en: "High" } },
  URGENT: { color: "#DC2626", labels: { pt: "Urgente", en: "Urgent" } },
};

/**
 * New-ticket notification, sent to admins when an owner reports an issue —
 * see docs/design/epic-7-email-system-templates.md §4.
 */
export function TicketNew({
  locale,
  condominiumName,
  condominiumAddress,
  reporterName,
  unitIdentifier,
  ticketTitle,
  category,
  priority,
  createdAt,
  ticketUrl,
}: TicketNewProps) {
  const previewText = t(locale, {
    pt: `Nova ocorrência: ${ticketTitle}`,
    en: `New ticket: ${ticketTitle}`,
  });
  const priorityInfo = priorityDot[priority];

  return (
    <EmailLayout
      locale={locale}
      previewText={previewText}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <Text>
        {t(locale, {
          pt: `Nova ocorrência reportada por ${reporterName} (Fração ${unitIdentifier})`,
          en: `New issue reported by ${reporterName} (Unit ${unitIdentifier})`,
        })}
      </Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Text style={fieldStyle}>
              <strong>{t(locale, { pt: "Título", en: "Title" })}:</strong>{" "}
              {ticketTitle}
            </Text>
            <Text style={fieldStyle}>
              <strong>{t(locale, { pt: "Categoria", en: "Category" })}:</strong>{" "}
              {category}
            </Text>
            <Text style={fieldStyle}>
              <strong>
                {t(locale, { pt: "Prioridade", en: "Priority" })}:
              </strong>{" "}
              <span
                aria-hidden="true"
                style={{ ...dotStyle, backgroundColor: priorityInfo.color }}
              />{" "}
              {t(locale, priorityInfo.labels)}
            </Text>
            <Text style={fieldStyle}>
              <strong>{t(locale, { pt: "Data", en: "Date" })}:</strong>{" "}
              {createdAt}
            </Text>
          </Column>
        </Row>
      </Section>

      <Button href={ticketUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver Ocorrência", en: "View Ticket" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
TicketNew.PreviewProps = {
  locale: "pt",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  reporterName: "João Silva",
  unitIdentifier: "A",
  ticketTitle: "Fuga de água no hall",
  category: "Canalização",
  priority: "HIGH",
  createdAt: "22/03/2026",
  ticketUrl: "https://app.condogest.pt/pt/admin/tickets/1",
} satisfies TicketNewProps;

export default TicketNew;

const fieldStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 8px 0",
};

const dotStyle: React.CSSProperties = {
  display: "inline-block",
  width: "10px",
  height: "10px",
  borderRadius: "50%",
};
