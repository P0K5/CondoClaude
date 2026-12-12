import type { ChargeKind } from "@prisma/client";
import { describeCharge } from "./charge-description";
import type { ChargeDescriptionTranslator } from "./charge-description";

// Stub translator mirroring the `payments.charge` message keys — lets this
// test stay independent of next-intl (see the helper's own type comment).
const t: ChargeDescriptionTranslator = (key, values) => {
  switch (key) {
    case "penaltyOn":
      return `Penalty on ${values?.quota}`;
    case "penalty":
      return "Penalty";
    case "adjustment":
      return "Adjustment";
    case "other":
      return "Charge";
  }
};

describe("describeCharge", () => {
  it("returns the quota description when the charge has a quota", () => {
    const description = describeCharge(
      {
        kind: "BUDGET",
        quota: { description: "Quota Ordinária" },
        parentCharge: null,
      },
      t,
    );

    expect(description).toBe("Quota Ordinária");
  });

  it("names the parent charge's quota for a penalty with a resolvable parent", () => {
    const description = describeCharge(
      {
        kind: "PENALTY",
        quota: null,
        parentCharge: { quota: { description: "Quota Ordinária" } },
      },
      t,
    );

    expect(description).toBe("Penalty on Quota Ordinária");
  });

  it("falls back to a generic penalty label when the parent has no quota", () => {
    const description = describeCharge(
      {
        kind: "PENALTY",
        quota: null,
        parentCharge: { quota: null },
      },
      t,
    );

    expect(description).toBe("Penalty");
  });

  it("falls back to a generic penalty label when there is no parent charge", () => {
    const description = describeCharge(
      {
        kind: "PENALTY",
        quota: null,
        parentCharge: null,
      },
      t,
    );

    expect(description).toBe("Penalty");
  });

  it("never chases the parent charge for an adjustment", () => {
    const description = describeCharge(
      {
        kind: "ADJUSTMENT",
        quota: null,
        parentCharge: { quota: { description: "Quota Ordinária" } },
      },
      t,
    );

    expect(description).toBe("Adjustment");
  });

  it("falls back to the most generic label for any other quota-less kind", () => {
    // No quota-less ChargeKind other than PENALTY/ADJUSTMENT exists today
    // (BUDGET always has a quota) — this exercises the forward-compat
    // fallback with a kind value outside the current enum.
    const description = describeCharge(
      {
        kind: "OTHER" as unknown as ChargeKind,
        quota: null,
        parentCharge: null,
      },
      t,
    );

    expect(description).toBe("Charge");
  });
});
