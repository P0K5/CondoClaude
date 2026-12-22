import { render, screen } from "@testing-library/react";
import { CreditApplied } from "../CreditApplied";
import type { CreditAppliedProps } from "../CreditApplied";

function renderTemplate(overrides: Partial<CreditAppliedProps> = {}) {
  return render(
    <CreditApplied
      locale="pt"
      recipientName="João"
      condominiumName="Edifício Central"
      condominiumAddress="Rua das Flores, 12"
      creditAmountApplied="€ 45,00"
      chargeAppliedTo={{ label: "Quota Ordinária", period: "Maio 2026" }}
      remainingCreditBalance="€ 15,00"
      portalUrl="https://app.condogest.pt/portal"
      {...overrides}
    />,
  );
}

describe("CreditApplied", () => {
  it("renders the amount applied, charge paid and remaining balance", () => {
    renderTemplate();
    expect(screen.getByText("€ 45,00")).toBeInTheDocument();
    expect(screen.getByText(/Quota Ordinária — Maio 2026/)).toBeInTheDocument();
    expect(screen.getByText("€ 15,00")).toBeInTheDocument();
    expect(screen.getByText(/Saldo de crédito restante/)).toBeInTheDocument();
  });

  it("omits the remaining-balance line entirely when the prop is not provided", () => {
    renderTemplate({ remainingCreditBalance: undefined });
    expect(
      screen.queryByText(/Saldo de crédito restante/),
    ).not.toBeInTheDocument();
  });

  it("marks the decorative checkmark aria-hidden while the heading stays real text", () => {
    const { container } = renderTemplate();
    const icon = container.querySelector('[aria-hidden="true"]');
    expect(icon).not.toBeNull();
    expect(icon?.textContent).toBe("✅");
    expect(screen.getByText("Crédito aplicado")).toBeInTheDocument();
  });

  it("renders English copy for the en locale", () => {
    renderTemplate({ locale: "en" });
    expect(screen.getByText(/Hello João/)).toBeInTheDocument();
    expect(screen.getByText("Credit applied")).toBeInTheDocument();
    expect(screen.getByText("View in Portal")).toBeInTheDocument();
  });
});
