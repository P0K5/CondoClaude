import * as React from "react";
import { Button, Heading, Hr, Text } from "@react-email/components";
import { EmailLayout, ctaButtonStyle } from "./components/EmailLayout";

export interface WelcomeProps {
  recipientName: string;
  unitIdentifier: string;
  condominiumName: string;
  condominiumAddress?: string;
  magicLinkUrl: string;
  /** Hours the magic link stays valid for. */
  expiresIn: number;
}

/**
 * Welcome / account-activation email, sent when an admin invites a new
 * owner — see docs/design/epic-7-email-system-templates.md §6.
 *
 * Unlike every other template, this one renders FULLY bilingual (PT then
 * EN) in the same email, because the recipient's locale preference isn't
 * known yet at this point (it's set once they sign in) — there is no
 * `locale` prop to switch on.
 */
export function Welcome({
  recipientName,
  unitIdentifier,
  condominiumName,
  condominiumAddress,
  magicLinkUrl,
  expiresIn,
}: WelcomeProps) {
  return (
    <EmailLayout
      locale="pt"
      previewText={`Bem-vindo ao CondoGest! / Welcome to CondoGest!`}
      condominiumName={condominiumName}
      condominiumAddress={condominiumAddress}
    >
      <Heading as="h2" style={titleStyle}>
        Bem-vindo ao CondoGest!
      </Heading>
      <Text style={subtitleStyle}>(Welcome to CondoGest!)</Text>

      <Hr style={hrStyle} />

      <Text>Olá {recipientName},</Text>
      <Text>
        Foi registado como proprietário da Fração {unitIdentifier} no condomínio{" "}
        {condominiumName}.
      </Text>
      <Text style={translationStyle}>
        (You have been registered as the owner of Unit {unitIdentifier} at{" "}
        {condominiumName}.)
      </Text>

      <Text>Para aceder ao portal, clique no botão abaixo:</Text>
      <Text style={translationStyle}>
        (To access the portal, click the button below:)
      </Text>

      <Button href={magicLinkUrl} style={ctaButtonStyle}>
        Aceder ao Portal / Access Portal
      </Button>

      <Text style={expiryStyle}>Este link expira em {expiresIn} horas.</Text>
      <Text style={translationStyle}>
        (This link expires in {expiresIn} hours.)
      </Text>
    </EmailLayout>
  );
}

// `npx react-email dev` (see /emails) renders the default export with these
// sample props.
Welcome.PreviewProps = {
  recipientName: "João",
  unitIdentifier: "A",
  condominiumName: "Edifício Central",
  condominiumAddress: "Rua das Flores, 12, Lisboa",
  magicLinkUrl: "https://app.condogest.pt/auth/magic-link?token=abc123",
  expiresIn: 24,
} satisfies WelcomeProps;

export default Welcome;

const titleStyle: React.CSSProperties = {
  fontSize: "20px",
  fontWeight: 700,
  margin: "0 0 4px 0",
};

const subtitleStyle: React.CSSProperties = {
  color: "#64748B",
  fontStyle: "italic",
  margin: "0 0 16px 0",
};

const translationStyle: React.CSSProperties = {
  color: "#64748B",
  fontStyle: "italic",
  margin: "0 0 16px 0",
};

const expiryStyle: React.CSSProperties = {
  margin: "20px 0 0 0",
};

const hrStyle: React.CSSProperties = {
  borderColor: "#E2E8F0",
  margin: "16px 0",
};
