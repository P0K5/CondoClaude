import { render, screen } from "@testing-library/react";
import { PenaltyApplied } from "../PenaltyApplied";
import type { PenaltyAppliedProps } from "../PenaltyApplied";

function renderTemplate(overrides: Partial<PenaltyAppliedProps> = {}) {
  return render(
    <PenaltyApplied
      locale="pt"
      recipientName="João"
      condominiumName="Edifício Central"
      condominiumAddress="Rua das Flores, 12"
      originalCharge={{
        label: "Quota Ordinária — Fevereiro 2026",
        amount: "€ 450,00",
        dueDate: "08/02/2026",
      }}
      penaltyAmount="€ 22,50"
      totalNowDue="€ 472,50"
      portalUrl="https://app.condogest.pt/portal"
      {...overrides}
    />,
  );
}

describe("PenaltyApplied", () => {
  it("renders the original charge, penalty and total now due", () => {
    renderTemplate();
    expect(
      screen.getByText(/Quota Ordinária — Fevereiro 2026/),
    ).toBeInTheDocument();
    expect(screen.getByText("€ 450,00")).toBeInTheDocument();
    expect(screen.getByText(/08\/02\/2026/)).toBeInTheDocument();
    expect(screen.getByText("€ 22,50")).toBeInTheDocument();
    expect(screen.getByText("€ 472,50")).toBeInTheDocument();
  });

  it("uses no warning/urgent iconography — factual, routine-consequence tone", () => {
    const { container } = renderTemplate();
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(container.textContent).not.toMatch(/⚠️|🚨|🔴/u);
  });

  it("renders English copy for the en locale", () => {
    renderTemplate({ locale: "en" });
    expect(screen.getByText(/Hello João/)).toBeInTheDocument();
    expect(screen.getByText("Total now due:")).toBeInTheDocument();
    expect(screen.getByText("View Details")).toBeInTheDocument();
  });
});
