import { render, screen } from "@testing-library/react";
import { TicketUpdate } from "../TicketUpdate";

describe("TicketUpdate", () => {
  it("renders the status change and the admin comment when given", () => {
    render(
      <TicketUpdate
        locale="pt"
        condominiumName="Edifício Central"
        ticketTitle="Fuga de água no hall"
        previousStatus="OPEN"
        newStatus="IN_PROGRESS"
        adminComment="O canalizador virá amanhã às 10:00."
        ticketUrl="https://app.condogest.pt/tickets/1"
      />,
    );
    expect(screen.getByText(/Aberto/)).toBeInTheDocument();
    expect(screen.getByText(/Em Progresso/)).toBeInTheDocument();
    expect(screen.getByText(/O canalizador virá amanhã/)).toBeInTheDocument();
  });

  it("omits the admin-comment block when none is given", () => {
    render(
      <TicketUpdate
        locale="en"
        condominiumName="Central Building"
        ticketTitle="Water leak"
        previousStatus="IN_PROGRESS"
        newStatus="RESOLVED"
        ticketUrl="https://app.condogest.pt/tickets/1"
      />,
    );
    expect(screen.queryByText(/Administrator comment/)).not.toBeInTheDocument();
    expect(screen.getByText(/Resolved/)).toBeInTheDocument();
  });
});
