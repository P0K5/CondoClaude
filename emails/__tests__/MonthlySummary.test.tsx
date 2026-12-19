import { render, screen } from "@testing-library/react";
import { MonthlySummary } from "../MonthlySummary";

function renderSummary(reserveFundHealthy: boolean) {
  return render(
    <MonthlySummary
      locale="pt"
      condominiumName="Edifício Central"
      month="Março"
      year={2026}
      revenue="€ 9.200,00"
      expenses="€ 3.400,00"
      balance="€ 5.800,00"
      collectionRate={72}
      paidCount={26}
      totalCount={36}
      pendingCount={5}
      pendingAmount="€ 2.100,00"
      overdueCount={5}
      overdueAmount="€ 1.500,00"
      openTickets={4}
      resolvedTickets={2}
      reserveFund="€ 8.450,00"
      reserveFundHealthy={reserveFundHealthy}
      dashboardUrl="https://app.condogest.pt/admin/financial/reports"
    />,
  );
}

describe("MonthlySummary", () => {
  it("renders the KPI grid and collection breakdown", () => {
    renderSummary(true);
    expect(
      screen.getAllByText(/Resumo Mensal — Março 2026/).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/€ 9.200,00/)).toBeInTheDocument();
    expect(screen.getByText(/72%/)).toBeInTheDocument();
    expect(screen.getByText(/26 de 36/)).toBeInTheDocument();
    expect(screen.getByText(/4 abertas, 2 resolvidas/)).toBeInTheDocument();
  });

  it("flags an unhealthy reserve fund", () => {
    renderSummary(false);
    expect(screen.getByText(/abaixo do mínimo/)).toBeInTheDocument();
  });

  it("flags a healthy reserve fund", () => {
    renderSummary(true);
    expect(screen.getByText(/acima do mínimo/)).toBeInTheDocument();
  });
});
