import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

// ---------------------------------------------------------------------------
// Shared design tokens — docs/design/epic-7-email-system-templates.md
// ---------------------------------------------------------------------------

export const emailTokens = {
  maxWidth: "600px",
  outerBackground: "#F8FAFC",
  cardBackground: "#FFFFFF",
  headerBackground: "#2A3F6F",
  headerText: "#FFFFFF",
  bodyText: "#0F172A",
  mutedText: "#64748B",
  ctaBackground: "#2A3F6F",
  ctaText: "#FFFFFF",
  linkColor: "#0EA5E9",
  border: "#E2E8F0",
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  bodyFontSize: "16px",
  smallFontSize: "14px",
} as const;

export type EmailLocale = "pt" | "en";

/**
 * Minimal inline translation helper shared by every template: pass both
 * strings, get back the one for `locale`. Deliberately not next-intl —
 * these templates render outside any request/middleware locale context
 * (triggered from cron jobs, server actions, Resend) and ship with their
 * own small bilingual dictionaries, same as the pre-existing
 * `components/emails/receipt-email.tsx` this issue migrates.
 */
export function t(
  locale: EmailLocale,
  strings: { pt: string; en: string },
): string {
  return strings[locale];
}

const footerCopy: Record<
  EmailLocale,
  { automated: string; preferences: string }
> = {
  pt: {
    automated: "Mensagem automática do CondoGest.",
    preferences: "Gerir preferências de notificação",
  },
  en: {
    automated: "Automated message from CondoGest.",
    preferences: "Manage notification preferences",
  },
};

export interface EmailLayoutProps {
  locale: EmailLocale;
  /** Text shown in the inbox preview line, before the email is opened. */
  previewText: string;
  condominiumName: string;
  /** Shown in the footer's copyright line, when known. */
  condominiumAddress?: string;
  /** Link to the user's notification-preferences page, when known — the
   * footer still renders the label as plain text without one, so this
   * layout works for templates/issues that don't have that URL yet. */
  preferencesUrl?: string;
  children: React.ReactNode;
}

/**
 * Shared master layout for every CondoGest transactional/notification
 * email: navy header (brand + condominium name), white content card on a
 * light gray page background, and a footer with copyright, address and
 * notification-preferences link. Table-based structure with inline styles
 * only, for email-client compatibility — see the design tokens table in
 * docs/design/epic-7-email-system-templates.md.
 */
export function EmailLayout({
  locale,
  previewText,
  condominiumName,
  condominiumAddress,
  preferencesUrl,
  children,
}: EmailLayoutProps) {
  const footer = footerCopy[locale];
  const year = new Date().getFullYear();

  return (
    <Html lang={locale}>
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          <Section style={headerStyle}>
            <Heading as="h1" style={brandStyle}>
              🏢 CondoGest
            </Heading>
            <Text style={condoNameStyle}>{condominiumName}</Text>
          </Section>

          <Section style={cardStyle}>{children}</Section>

          <Section style={footerStyle}>
            <Hr style={hrStyle} />
            <Text style={footerTextStyle}>
              © {year} {condominiumName}
              {condominiumAddress ? ` • ${condominiumAddress}` : ""}
            </Text>
            <Text style={footerTextStyle}>{footer.automated}</Text>
            {preferencesUrl ? (
              <Link href={preferencesUrl} style={footerLinkStyle}>
                {footer.preferences}
              </Link>
            ) : (
              <Text style={footerTextStyle}>{footer.preferences}</Text>
            )}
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
  backgroundColor: emailTokens.outerBackground,
  fontFamily: emailTokens.fontFamily,
  margin: 0,
  padding: "24px 0",
};

const containerStyle: React.CSSProperties = {
  maxWidth: emailTokens.maxWidth,
  margin: "0 auto",
  backgroundColor: emailTokens.cardBackground,
  borderRadius: "8px",
  overflow: "hidden",
};

const headerStyle: React.CSSProperties = {
  backgroundColor: emailTokens.headerBackground,
  padding: "24px 32px",
  textAlign: "center" as const,
};

const brandStyle: React.CSSProperties = {
  color: emailTokens.headerText,
  fontSize: "20px",
  fontWeight: 700,
  margin: "0 0 4px 0",
};

const condoNameStyle: React.CSSProperties = {
  color: emailTokens.headerText,
  fontSize: emailTokens.smallFontSize,
  margin: 0,
  opacity: 0.9,
};

const cardStyle: React.CSSProperties = {
  padding: "32px",
  color: emailTokens.bodyText,
  fontSize: emailTokens.bodyFontSize,
  lineHeight: "1.6",
};

const footerStyle: React.CSSProperties = {
  padding: "0 32px 24px 32px",
};

const hrStyle: React.CSSProperties = {
  borderColor: emailTokens.border,
  margin: "0 0 16px 0",
};

const footerTextStyle: React.CSSProperties = {
  color: emailTokens.mutedText,
  fontSize: emailTokens.smallFontSize,
  margin: "0 0 4px 0",
  textAlign: "center" as const,
};

const footerLinkStyle: React.CSSProperties = {
  color: emailTokens.linkColor,
  fontSize: emailTokens.smallFontSize,
  textDecoration: "underline",
  display: "block",
  textAlign: "center" as const,
};

// ---------------------------------------------------------------------------
// Shared building blocks reused across templates
// ---------------------------------------------------------------------------

export const infoBoxStyle: React.CSSProperties = {
  backgroundColor: emailTokens.outerBackground,
  border: `1px solid ${emailTokens.border}`,
  borderRadius: "6px",
  padding: "20px",
  margin: "20px 0",
};

/** "Good news" variant of infoBoxStyle — shared by MidYearRevision's CREDIT
 * variant and CreditApplied (docs/design/epic-7-email-system-templates.md
 * §9, §11), both framed as friendly/positive outcomes. */
export const successBoxStyle: React.CSSProperties = {
  ...infoBoxStyle,
  backgroundColor: "#ECFDF5",
  borderColor: "#A7F3D0",
};

/** "Owe more" variant of infoBoxStyle — same amber tokens as
 * PaymentReminder's warning box (§2), shared by MidYearRevision's
 * MORE_OWED variant (§9). */
export const warningBoxStyle: React.CSSProperties = {
  ...infoBoxStyle,
  backgroundColor: "#FFFBEB",
  borderColor: "#FDE68A",
};

export const ctaButtonStyle: React.CSSProperties = {
  backgroundColor: emailTokens.ctaBackground,
  color: emailTokens.ctaText,
  borderRadius: "6px",
  padding: "12px 24px",
  fontSize: emailTokens.bodyFontSize,
  fontWeight: 600,
  textDecoration: "none",
  textAlign: "center" as const,
  display: "inline-block",
};
