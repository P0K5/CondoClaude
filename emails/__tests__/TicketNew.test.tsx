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

  it("marks the decorative priority dot aria-hidden while the priority level stays real accessible text", () => {
    const { container } = render(
      <TicketNew
        locale="pt"
        condominiumName="Edifício Central"
        reporterName="João Silva"
        unitIdentifier="A"
        ticketTitle="Fuga de água no hall"
        category="Canalização"
        priority="URGENT"
        createdAt="22/03/2026"
        ticketUrl="https://app.condogest.pt/tickets/1"
      />,
    );
    const dot = container.querySelector('[aria-hidden="true"]');
    expect(dot).not.toBeNull();
    expect(dot).toHaveAttribute("aria-hidden", "true");
    // The priority level itself must be real, readable text — not conveyed
    // only via the hidden decorative dot's color.
    expect(screen.getByText(/Urgente/)).toBeInTheDocument();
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
