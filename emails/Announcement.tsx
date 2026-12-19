import * as React from "react";
import { Button, Heading, Hr, Text } from "@react-email/components";
import {
  EmailLayout,
  type EmailLocale,
  ctaButtonStyle,
  t,
} from "./components/EmailLayout";

export type AnnouncementType = "INFO" | "WARNING" | "URGENT" | "MAINTENANCE";

export interface AnnouncementProps {
  locale: EmailLocale;
  condominiumName: string;
  condominiumAddress?: string;
  title: string;
  body: string;
  type: AnnouncementType;
  publishedAt: string;
  portalUrl: string;
}

const badgeStyles: Record<
  AnnouncementType,
  {
    icon: string;
    background: string;
    color: string;
    labels: { pt: string; en: string };
  }
> = {
  INFO: {
    icon: "ℹ️",
    background: "#DBEAFE",
    color: "#1D4ED8",
    labels: { pt: "INFORMAÇÃO", en: "INFO" },
  },
  WARNING: {
    icon: "⚠️",
    background: "#FEF3C7",
    color: "#B45309",
    labels: { pt: "AVISO", en: "WARNING" },
  },
  URGENT: {
    icon: "🚨",
    background: "#FEE2E2",
    color: "#B91C1C",
    labels: { pt: "URGENTE", en: "URGENT" },
  },
  MAINTENANCE: {
    icon: "🔧",
    background: "#E2E8F0",
    color: "#334155",
    labels: { pt: "MANUTENÇÃO", en: "MAINTENANCE" },
  },
};

/**
 * General announcement, sent when an admin publishes one with "send email"
 * toggled on — see docs/design/epic-7-email-system-templates.md §3.
 * `body` is plain text (one paragraph per line); it is not sanitized/parsed
 * as HTML, so no markup is accepted here.
 */
export function Announcement({
  locale,
  condominiumName,
  condominiumAddress,
  title,
  body,
  type,
  publishedAt,
  portalUrl,
}: AnnouncementProps) {
  const badge = badgeStyles[type];
  const paragraphs = body.split("\n").filter((line) => line.trim().length > 0);

  return (
    <EmailLayout
      locale={locale}
      previewText={title}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <span
        role="img"
        aria-label={t(locale, badge.labels)}
        style={{
          ...badgeStyle,
          backgroundColor: badge.background,
          color: badge.color,
        }}
      >
        {badge.icon} {t(locale, badge.labels)}
      </span>

      <Heading as="h2" style={titleStyle}>
        {title}
      </Heading>

      <Hr style={hrStyle} />

      {paragraphs.map((paragraph, index) => (
        <Text key={index}>{paragraph}</Text>
      ))}

      <Hr style={hrStyle} />

      <Text style={mutedStyle}>
        {t(locale, { pt: "Publicado em", en: "Published on" })} {publishedAt}
      </Text>

      <Button href={portalUrl} style={ctaButtonStyle}>
        {t(locale, { pt: "Ver no Portal", en: "View in Portal" })}
      </Button>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
Announcement.PreviewProps = {
  locale: "pt",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  title: "Manutenção do Elevador",
  body: "O elevador estará indisponível no dia 25 de março, das 9:00 às 17:00, para manutenção anual.",
  type: "WARNING",
  publishedAt: "22/03/2026",
  portalUrl: "https://app.condogest.pt/pt/portal",
} satisfies AnnouncementProps;

export default Announcement;

const badgeStyle: React.CSSProperties = {
  display: "inline-block",
  borderRadius: "4px",
  padding: "4px 10px",
  fontSize: "12px",
  fontWeight: 700,
  letterSpacing: "0.04em",
  marginBottom: "16px",
};

const titleStyle: React.CSSProperties = {
  fontSize: "20px",
  fontWeight: 700,
  margin: "0 0 8px 0",
};

const hrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "16px 0",
};

const mutedStyle: React.CSSProperties = {
  color: "#64748B",
  fontSize: "13px",
};
