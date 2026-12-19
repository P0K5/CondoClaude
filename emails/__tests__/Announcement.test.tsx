import { render, screen } from "@testing-library/react";
import { Announcement } from "../Announcement";

describe("Announcement", () => {
  it("renders the title, body paragraphs and the type badge", () => {
    render(
      <Announcement
        locale="pt"
        condominiumName="Edifício Central"
        title="Manutenção do Elevador"
        body={
          "O elevador estará indisponível no dia 25 de março.\n\nPedimos desculpa pelo incómodo."
        }
        type="WARNING"
        publishedAt="22/03/2026"
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    expect(
      screen.getAllByText("Manutenção do Elevador").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(/elevador estará indisponível/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pedimos desculpa/)).toBeInTheDocument();
    expect(screen.getByText(/AVISO/)).toBeInTheDocument();
  });

  it("hides only the decorative badge icon from assistive tech, keeping the label as real text", () => {
    const { container } = render(
      <Announcement
        locale="pt"
        condominiumName="Edifício Central"
        title="Manutenção do Elevador"
        body="O elevador estará indisponível no dia 25 de março."
        type="URGENT"
        publishedAt="22/03/2026"
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    const icon = container.querySelector('[aria-hidden="true"]');
    expect(icon).not.toBeNull();
    // The badge's own container must NOT be hidden/role=img — its label is
    // real text, not an image needing an aria-label substitute for it.
    expect(icon?.closest('[role="img"]')).toBeNull();
    expect(screen.getByText(/URGENTE/)).toBeInTheDocument();
  });

  it.each([
    ["INFO", "INFO"],
    ["URGENT", "URGENT"],
    ["MAINTENANCE", "MAINTENANCE"],
  ] as const)("renders the %s badge label in English", (type, expected) => {
    render(
      <Announcement
        locale="en"
        condominiumName="Central Building"
        title="Notice"
        body="Body text."
        type={type}
        publishedAt="22/03/2026"
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    expect(screen.getByText(new RegExp(expected))).toBeInTheDocument();
  });
});
