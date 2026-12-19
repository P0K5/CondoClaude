import { render, screen } from "@testing-library/react";
import { EmailLayout } from "../components/EmailLayout";

describe("EmailLayout", () => {
  it("renders the brand, condominium name and body content", () => {
    render(
      <EmailLayout
        locale="pt"
        previewText="Preview"
        condominiumName="Edifício Central"
      >
        <p>Body content</p>
      </EmailLayout>,
    );
    expect(screen.getByText("🏢 CondoGest")).toBeInTheDocument();
    expect(screen.getByText("Edifício Central")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("renders the footer's automated-message copy per locale", () => {
    const { rerender } = render(
      <EmailLayout
        locale="pt"
        previewText="Preview"
        condominiumName="Edifício Central"
      >
        <p>Body</p>
      </EmailLayout>,
    );
    expect(
      screen.getByText("Mensagem automática do CondoGest."),
    ).toBeInTheDocument();

    rerender(
      <EmailLayout
        locale="en"
        previewText="Preview"
        condominiumName="Edifício Central"
      >
        <p>Body</p>
      </EmailLayout>,
    );
    expect(
      screen.getByText("Automated message from CondoGest."),
    ).toBeInTheDocument();
  });

  it("renders the preferences link as a real link when preferencesUrl is given", () => {
    render(
      <EmailLayout
        locale="en"
        previewText="Preview"
        condominiumName="Edifício Central"
        preferencesUrl="https://app.condogest.pt/settings/notifications"
      >
        <p>Body</p>
      </EmailLayout>,
    );
    expect(
      screen.getByRole("link", { name: "Manage notification preferences" }),
    ).toHaveAttribute(
      "href",
      "https://app.condogest.pt/settings/notifications",
    );
  });

  it("falls back to plain text for the preferences label when no URL is given", () => {
    render(
      <EmailLayout
        locale="en"
        previewText="Preview"
        condominiumName="Edifício Central"
      >
        <p>Body</p>
      </EmailLayout>,
    );
    expect(
      screen.queryByRole("link", { name: "Manage notification preferences" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Manage notification preferences"),
    ).toBeInTheDocument();
  });

  it("includes the condominium address in the copyright line when given", () => {
    render(
      <EmailLayout
        locale="en"
        previewText="Preview"
        condominiumName="Edifício Central"
        condominiumAddress="Rua das Flores, 12"
      >
        <p>Body</p>
      </EmailLayout>,
    );
    expect(screen.getByText(/Rua das Flores, 12/)).toBeInTheDocument();
  });
});
