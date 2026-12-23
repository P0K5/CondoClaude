import { render, screen } from "@testing-library/react";
import { AnnualBudgetActivation } from "../AnnualBudgetActivation";
import type { AnnualBudgetActivationProps } from "../AnnualBudgetActivation";

function renderTemplate(overrides: Partial<AnnualBudgetActivationProps> = {}) {
  return render(
    <AnnualBudgetActivation
      locale="pt"
      recipientName="João"
      condominiumName="Edifício Central"
      condominiumAddress="Rua das Flores, 12"
      fiscalYear={2026}
      effectiveDate="1 de janeiro de 2026"
      feeLines={[
        {
          label: "Quota Ordinária",
          monthlyAmount: "€ 450,00",
          isReserveFund: false,
        },
        {
          label: "Fundo de Reserva",
          monthlyAmount: "€ 45,00",
          isReserveFund: true,
        },
      ]}
      installments={12}
      dueDayOfMonth={8}
      portalUrl="https://app.condogest.pt/portal"
      {...overrides}
    />,
  );
}

describe("AnnualBudgetActivation", () => {
  it("renders the fiscal year, effective date and fee lines", () => {
    renderTemplate();
    expect(screen.getByText(/Orçamento 2026 — em vigor/)).toBeInTheDocument();
    expect(screen.getByText(/Quota Ordinária/)).toBeInTheDocument();
    expect(screen.getByText(/1 de janeiro de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/12 prestações/)).toBeInTheDocument();
  });

  it("renders the reserve-fund line indented under its ordinary sibling", () => {
    renderTemplate();
    const rfLine = screen.getByText(/Fundo de Reserva/);
    expect(rfLine.textContent).toMatch(/^↳/);
  });

  it("marks the decorative calendar icon aria-hidden while the heading stays real text", () => {
    const { container } = renderTemplate();
    const icon = container.querySelector('[aria-hidden="true"]');
    expect(icon).not.toBeNull();
    expect(icon?.textContent).toBe("📅");
    expect(screen.getByText(/Orçamento 2026 — em vigor/)).toBeInTheDocument();
  });

  it("renders English copy for the en locale", () => {
    renderTemplate({ locale: "en" });
    expect(screen.getByText(/Hello João/)).toBeInTheDocument();
    expect(screen.getByText("View Budget")).toBeInTheDocument();
    expect(screen.getByText(/Budget 2026 — active/)).toBeInTheDocument();
  });
});
