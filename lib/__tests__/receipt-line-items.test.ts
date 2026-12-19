import {
  buildReceiptLineItems,
  type ReceiptPaymentInput,
} from "../receipt-line-items";

const t = (key: string) => key;

function payment(
  overrides: Partial<ReceiptPaymentInput["charge"]> & { amount?: number },
): ReceiptPaymentInput {
  const { amount, ...chargeOverrides } = overrides;
  return {
    amount: amount ?? 450,
    charge: {
      kind: "BUDGET",
      quotaId: "quota-ordinary",
      quota: {
        description: "Quota Ordinária — Março 2026",
        type: "ORDINARY",
        parentQuotaId: null,
      },
      parentCharge: null,
      dueDate: new Date("2026-03-08"),
      ...chargeOverrides,
    },
  };
}

describe("buildReceiptLineItems", () => {
  it("nests a reserve-fund charge under its ordinary sibling via Quota.parentQuotaId", () => {
    const items = buildReceiptLineItems(
      [
        payment({ amount: 450, quotaId: "quota-ordinary" }),
        payment({
          amount: 45,
          quotaId: "quota-rf",
          quota: {
            description: "Fundo de Reserva — Março 2026",
            type: "RESERVE_FUND",
            parentQuotaId: "quota-ordinary",
          },
        }),
      ],
      t,
    );

    expect(items).toHaveLength(1);
    expect(items[0]!.kind).toBe("BUDGET");
    expect(items[0]!.label).toBe("Quota Ordinária — Março 2026");
    expect(items[0]!.children).toEqual([
      { label: "Fundo de Reserva — Março 2026", amount: "€ 45,00" },
    ]);
  });

  it("does NOT use Charge.parentChargeId to find the reserve-fund sibling", () => {
    // parentCharge is populated (as it would be for a PENALTY/ADJUSTMENT),
    // but grouping must ignore it for RF matching — only Quota.parentQuotaId
    // matters. Here parentQuotaId deliberately does NOT match the ordinary
    // charge's quotaId, so the RF charge must NOT be nested.
    const items = buildReceiptLineItems(
      [
        payment({ amount: 450, quotaId: "quota-ordinary" }),
        payment({
          amount: 45,
          quotaId: "quota-rf",
          quota: {
            description: "Fundo de Reserva — Março 2026",
            type: "RESERVE_FUND",
            parentQuotaId: "some-other-quota",
          },
          parentCharge: {
            quota: { description: "Quota Ordinária — Março 2026" },
          },
        }),
      ],
      t,
    );

    const budgetItems = items.filter((i) => i.kind === "BUDGET");
    expect(budgetItems).toHaveLength(2);
    expect(budgetItems.every((i) => !i.children)).toBe(true);
  });

  it("renders an orphan reserve-fund charge (no sibling in this receipt) as its own top-level BUDGET row", () => {
    const items = buildReceiptLineItems(
      [
        payment({
          amount: 45,
          quotaId: "quota-rf",
          quota: {
            description: "Fundo de Reserva — Março 2026",
            type: "RESERVE_FUND",
            parentQuotaId: "quota-ordinary-not-in-receipt",
          },
        }),
      ],
      t,
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      kind: "BUDGET",
      label: "Fundo de Reserva — Março 2026",
      amount: "€ 45,00",
    });
  });

  it("only includes groups that have at least one charge of that kind", () => {
    const items = buildReceiptLineItems([payment({ amount: 450 })], t);
    const kinds = new Set(items.map((i) => i.kind));
    expect(kinds).toEqual(new Set(["BUDGET"]));
  });

  it("groups PENALTY and ADJUSTMENT charges separately, without children", () => {
    const items = buildReceiptLineItems(
      [
        payment({ amount: 450 }),
        payment({
          amount: 22.5,
          kind: "PENALTY",
          quotaId: null,
          quota: null,
          parentCharge: {
            quota: { description: "Quota Ordinária — Fevereiro 2026" },
          },
          dueDate: new Date("2026-03-10"),
        }),
        payment({
          amount: 10,
          kind: "ADJUSTMENT",
          quotaId: null,
          quota: null,
          parentCharge: null,
          dueDate: new Date("2026-03-11"),
        }),
      ],
      t,
    );

    expect(items.map((i) => i.kind)).toEqual([
      "BUDGET",
      "PENALTY",
      "ADJUSTMENT",
    ]);
    expect(items.find((i) => i.kind === "PENALTY")?.children).toBeUndefined();
    expect(
      items.find((i) => i.kind === "ADJUSTMENT")?.children,
    ).toBeUndefined();
  });

  it("orders each group by dueDate ascending", () => {
    const items = buildReceiptLineItems(
      [
        payment({
          amount: 450,
          quotaId: "quota-april",
          quota: {
            description: "Quota Ordinária — Abril 2026",
            type: "ORDINARY",
            parentQuotaId: null,
          },
          dueDate: new Date("2026-04-08"),
        }),
        payment({
          amount: 450,
          quotaId: "quota-march",
          quota: {
            description: "Quota Ordinária — Março 2026",
            type: "ORDINARY",
            parentQuotaId: null,
          },
          dueDate: new Date("2026-03-08"),
        }),
      ],
      t,
    );

    expect(items.map((i) => i.label)).toEqual([
      "Quota Ordinária — Março 2026",
      "Quota Ordinária — Abril 2026",
    ]);
  });
});
