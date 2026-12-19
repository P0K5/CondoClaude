import { render, screen } from "@testing-library/react";
import { PaymentReminder } from "../PaymentReminder";

describe("PaymentReminder", () => {
  it("renders every overdue charge with its days-overdue count", () => {
    render(
      <PaymentReminder
        locale="pt"
        recipientName="João"
        condominiumName="Edifício Central"
        overdueCharges={[
          {
            label: "Quota Ordinária Mar 2026",
            amount: "€ 450,00",
            daysOverdue: 12,
          },
          {
            label: "Quota Ordinária Fev 2026",
            amount: "€ 450,00",
            daysOverdue: 42,
          },
        ]}
        totalOverdue="€ 900,00"
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    expect(screen.getByText(/Quota Ordinária Mar 2026/)).toBeInTheDocument();
    expect(screen.getByText(/12 dias/)).toBeInTheDocument();
    expect(screen.getByText(/42 dias/)).toBeInTheDocument();
    expect(screen.getByText(/Total em atraso/)).toBeInTheDocument();
  });

  it("renders English copy for the en locale", () => {
    render(
      <PaymentReminder
        locale="en"
        recipientName="John"
        condominiumName="Central Building"
        overdueCharges={[
          {
            label: "Ordinary Fee Mar 2026",
            amount: "€ 450.00",
            daysOverdue: 12,
          },
        ]}
        totalOverdue="€ 450.00"
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    expect(screen.getByText(/12 days/)).toBeInTheDocument();
    expect(screen.getByText("View Details")).toBeInTheDocument();
  });
});
