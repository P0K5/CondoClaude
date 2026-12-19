import { render, screen } from "@testing-library/react";
import { Welcome } from "../Welcome";

describe("Welcome", () => {
  it("renders both Portuguese and English copy in the same email", () => {
    render(
      <Welcome
        recipientName="João"
        unitIdentifier="A"
        condominiumName="Edifício Central"
        magicLinkUrl="https://app.condogest.pt/auth/magic-link?token=abc"
        expiresIn={24}
      />,
    );
    expect(screen.getByText("Bem-vindo ao CondoGest!")).toBeInTheDocument();
    expect(screen.getByText("(Welcome to CondoGest!)")).toBeInTheDocument();
    expect(screen.getByText(/Olá João/)).toBeInTheDocument();
    expect(screen.getByText(/You have been registered/)).toBeInTheDocument();
    expect(
      screen.getByText("Aceder ao Portal / Access Portal"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Este link expira em 24 horas/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This link expires in 24 hours/),
    ).toBeInTheDocument();
  });

  it("links the CTA to the magic link URL", () => {
    render(
      <Welcome
        recipientName="João"
        unitIdentifier="A"
        condominiumName="Edifício Central"
        magicLinkUrl="https://app.condogest.pt/auth/magic-link?token=abc"
        expiresIn={24}
      />,
    );
    expect(
      screen.getByRole("link", { name: "Aceder ao Portal / Access Portal" }),
    ).toHaveAttribute(
      "href",
      "https://app.condogest.pt/auth/magic-link?token=abc",
    );
  });
});
