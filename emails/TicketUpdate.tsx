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

export type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

export interface TicketUpdateProps {
  locale: EmailLocale;
  condominiumName: string;
  condominiumAddress?: string;
  ticketTitle: string;
  previousStatus: TicketStatus;
  newStatus: TicketStatus;
  adminComment?: string;
  ticketUrl: string;
}

const statusInfo: Record<
  TicketStatus,
  { color: string; icon: string; labels: { pt: string; en: string } }
> = {
  OPEN: { color: "#EAB308", icon: "🟡", labels: { pt: "Aberto", en: "Open" } },
  IN_PROGRESS: {
    color: "#0EA5E9",
    icon: "🔵",
    labels: { pt: "Em Progresso", en: "In Progress" },
  },
  RESOLVED: {
    color: "#16A34A",
    icon: "🟢",
    labels: { pt: "Resolvido", en: "Resolved" },
  },
  CLOSED: {
    color: "#64748B",
    icon: "⚪",
    labels: { pt: "Fechado", en: "Closed" },
  },
};

/**
 * Ticket status-change notification, sent to the reporter when an admin
 * updates a ticket — see docs/design/epic-7-email-system-templates.md §5.
 */
export function TicketUpdate({
  locale,
  condominiumName,
  condominiumAddress,
  ticketTitle,
  previousStatus,
  newStatus,
  adminComment,
  ticketUrl,
}: TicketUpdateProps) {
  const previewText = t(locale, {
    pt: `A sua ocorrência "${ticketTitle}" foi atualizada`,
    en: `Your ticket "${ticketTitle}" was updated`,
  });
  const previous = statusInfo[previousStatus];
  const next = statusInfo[newStatus];

  return (
    <EmailLayout
      locale={locale}
      previewText={previewText}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <Text>
        {t(locale, {
          pt: "A sua ocorrência foi atualizada.",
          en: "Your issue has been updated.",
        })}
      </Text>

      <Section style={infoBoxStyle}>
        <Row>
          <Column>
            <Text style={titleFieldStyle}>&ldquo;{ticketTitle}&rdquo;</Text>
            <Hr style={hrStyle} />
            <Text style={fieldStyle}>
              <strong>
                {t(locale, { pt: "Estado anterior", en: "Previous status" })}:
              </strong>{" "}
              {previous.icon} {t(locale, previous.labels)}
            </Text>
            <Text style={fieldStyle}>
              <strong>
                {t(locale, { pt: "Novo estado", en: "New status" })}:
              </strong>{" "}
              {next.icon} {t(locale, next.labels)}
            </Text>
            {adminComment ? (
              <>
                <Hr style={hrStyle} />
                <Text style={fieldStyle}>
                  <strong>
                    {t(locale, {
                      pt: "Comentário do administrador",
                      en: "Administrator comment",
                    })}
                    :
                  </strong>
                </Text>
                <Text style={commentStyle}>&ldquo;{adminComment}&rdquo;</Text>
              </>
            ) : null}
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
TicketUpdate.PreviewProps = {
  locale: "pt",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  ticketTitle: "Fuga de água no hall",
  previousStatus: "OPEN",
  newStatus: "IN_PROGRESS",
  adminComment: "O canalizador virá amanhã às 10:00.",
  ticketUrl: "https://app.condogest.pt/pt/portal/tickets/1",
} satisfies TicketUpdateProps;

export default TicketUpdate;

const titleFieldStyle: React.CSSProperties = {
  fontSize: "15px",
  fontWeight: 600,
  fontStyle: "italic",
  margin: "0 0 8px 0",
};

const fieldStyle: React.CSSProperties = {
  fontSize: "14px",
  margin: "0 0 8px 0",
};

const commentStyle: React.CSSProperties = {
  fontSize: "14px",
  fontStyle: "italic",
  color: "#334155",
  margin: 0,
};

const hrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "12px 0",
};
