import { render, screen } from "@testing-library/react";
import { PaymentReceipt } from "../PaymentReceipt";
import type { ReceiptLineItem } from "@/lib/receipt-line-items";

const lineItems: ReceiptLineItem[] = [
  {
    kind: "BUDGET",
    label: "Quota Ordinária — Março 2026",
    amount: "€ 450,00",
    children: [{ label: "Fundo de Reserva", amount: "€ 45,00" }],
  },
  {
    kind: "PENALTY",
    label: "Penalidade — atraso Fev 2026",
    amount: "€ 22,50",
  },
  {
    kind: "ADJUSTMENT",
    label: "Ajuste manual — correção quota",
    amount: "€ 10,00",
  },
];

function renderReceipt(locale: "pt" | "en" = "pt") {
  return render(
    <PaymentReceipt
      locale={locale}
      recipientName="João"
      condominiumName="Edifício Central"
      condominiumAddress="Rua das Flores, 12"
      receiptNumber="REC-2026-047"
      amount="€ 482,50"
      paymentMethod="Transferência Bancária"
      paymentDate="22 de março de 2026"
      lineItems={lineItems}
      portalUrl="https://app.condogest.pt/portal"
    />,
  );
}

describe("PaymentReceipt", () => {
  it("renders the receipt summary fields", () => {
    renderReceipt();
    expect(screen.getByText("REC-2026-047")).toBeInTheDocument();
    expect(screen.getByText("Transferência Bancária")).toBeInTheDocument();
    expect(screen.getByText(/22 de março de 2026/)).toBeInTheDocument();
  });

  it("renders a group header only for kinds present in lineItems", () => {
    renderReceipt();
    expect(screen.getByText("Quotas")).toBeInTheDocument();
    expect(screen.getByText("Penalidades")).toBeInTheDocument();
    expect(screen.getByText("Ajustes")).toBeInTheDocument();
  });

  it("omits a group header when no charge of that kind is present", () => {
    render(
      <PaymentReceipt
        locale="pt"
        recipientName="João"
        condominiumName="Edifício Central"
        receiptNumber="REC-2026-048"
        amount="€ 450,00"
        paymentMethod="Transferência Bancária"
        paymentDate="22 de março de 2026"
        lineItems={[
          {
            kind: "BUDGET",
            label: "Quota Ordinária — Abril 2026",
            amount: "€ 450,00",
          },
        ]}
        portalUrl="https://app.condogest.pt/portal"
      />,
    );
    expect(screen.getByText("Quotas")).toBeInTheDocument();
    expect(screen.queryByText("Penalidades")).not.toBeInTheDocument();
    expect(screen.queryByText("Ajustes")).not.toBeInTheDocument();
  });

  it("renders the reserve-fund sub-line under its ordinary sibling, indented", () => {
    renderReceipt();
    const subLine = screen.getByText(/Fundo de Reserva/);
    expect(subLine.textContent).toMatch(/^↳/);
  });

  it("renders English copy for the en locale", () => {
    renderReceipt("en");
    expect(screen.getByText(/Hello João/)).toBeInTheDocument();
    expect(screen.getByText("Fees")).toBeInTheDocument();
    expect(screen.getByText("View in Portal")).toBeInTheDocument();
  });
});
