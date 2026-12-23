import { render, screen } from "@testing-library/react";
import { MidYearRevision } from "../MidYearRevision";
import type { MidYearRevisionProps } from "../MidYearRevision";

function renderTemplate(overrides: Partial<MidYearRevisionProps> = {}) {
  return render(
    <MidYearRevision
      locale="pt"
      recipientName="João"
      condominiumName="Edifício Central"
      condominiumAddress="Rua das Flores, 12"
      fiscalYear={2026}
      revisionVersion={2}
      variant="MORE_OWED"
      affectedMonths={[
        { label: "Março 2026", amount: "€ 25,00" },
        { label: "Abril 2026", amount: "€ 25,00" },
      ]}
      totalAmount="€ 50,00"
      portalUrl="https://app.condogest.pt/portal"
      {...overrides}
    />,
  );
}

describe("MidYearRevision", () => {
  it("MORE_OWED variant: shows a '+' sign on each affected month and the warning framing", () => {
    renderTemplate();
    expect(screen.getByText("Ajuste ao orçamento")).toBeInTheDocument();
    expect(screen.getAllByText("+ € 25,00").length).toBe(2);
    expect(screen.getByText("Total adicional:")).toBeInTheDocument();
    expect(
      screen.getByText(/Estas quotas de ajuste seguem/),
    ).toBeInTheDocument();
  });

  it("MORE_OWED variant: never mentions credit framing", () => {
    renderTemplate();
    expect(screen.queryByText("Crédito atribuído")).not.toBeInTheDocument();
    expect(screen.queryByText(/usado automaticamente/)).not.toBeInTheDocument();
  });

  it("CREDIT variant: shows a '−' sign on each affected month and the friendly framing", () => {
    renderTemplate({
      variant: "CREDIT",
      affectedMonths: [
        { label: "Março 2026", amount: "€ 15,00" },
        { label: "Abril 2026", amount: "€ 15,00" },
      ],
      totalAmount: "€ 30,00",
    });
    expect(screen.getByText("Crédito atribuído")).toBeInTheDocument();
    expect(screen.getAllByText("− € 15,00").length).toBe(2);
    expect(screen.getByText("Crédito total:")).toBeInTheDocument();
    expect(
      screen.getByText(/usado automaticamente para pagar/),
    ).toBeInTheDocument();
  });

  it("CREDIT variant: never mentions the owe-more warning framing", () => {
    renderTemplate({ variant: "CREDIT" });
    expect(screen.queryByText("Ajuste ao orçamento")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/seguem as mesmas regras/),
    ).not.toBeInTheDocument();
  });

  it("marks the decorative variant icon aria-hidden while the heading stays real text", () => {
    const { container } = renderTemplate();
    const icon = container.querySelector('[aria-hidden="true"]');
    expect(icon).not.toBeNull();
    expect(icon?.textContent).toBe("⚠️");
    expect(screen.getByText("Ajuste ao orçamento")).toBeInTheDocument();
  });

  it("renders English copy for the en locale", () => {
    renderTemplate({ locale: "en", variant: "CREDIT" });
    expect(screen.getByText(/Hello João/)).toBeInTheDocument();
    expect(screen.getByText("Credit applied")).toBeInTheDocument();
    expect(screen.getByText("View Details")).toBeInTheDocument();
  });
});
