import { render, screen } from "@testing-library/react";
import { TicketNew } from "../TicketNew";

describe("TicketNew", () => {
  it("renders the reporter, ticket details and priority label", () => {
    render(
      <TicketNew
        locale="pt"
        condominiumName="Edifício Central"
        reporterName="João Silva"
        unitIdentifier="A"
        ticketTitle="Fuga de água no hall"
        category="Canalização"
        priority="HIGH"
        createdAt="22/03/2026"
        ticketUrl="https://app.condogest.pt/tickets/1"
      />,
    );
    expect(screen.getByText(/João Silva/)).toBeInTheDocument();
    expect(screen.getAllByText(/Fuga de água no hall/).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText(/Canalização/)).toBeInTheDocument();
    expect(screen.getByText(/Alta/)).toBeInTheDocument();
  });

  it("renders English copy for the en locale", () => {
    render(
      <TicketNew
        locale="en"
        condominiumName="Central Building"
        reporterName="John Smith"
        unitIdentifier="A"
        ticketTitle="Water leak in the hall"
        category="Plumbing"
        priority="URGENT"
        createdAt="22/03/2026"
        ticketUrl="https://app.condogest.pt/tickets/1"
      />,
    );
    expect(screen.getByText(/Urgent/)).toBeInTheDocument();
    expect(screen.getByText("View Ticket")).toBeInTheDocument();
  });
});
