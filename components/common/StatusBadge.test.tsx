/**
 * Component tests for StatusBadge
 *
 * Covers #219: the dashboard's "Penalty only" badge must render through the
 * shared StatusBadge component (variant PENALTY_ONLY) instead of a raw
 * inline <span>, while preserving the data-testid used by e2e tests and the
 * accessible label.
 */

import { render, screen } from "@testing-library/react";
import { StatusBadge } from "./StatusBadge";

jest.mock("next-intl", () => ({
  useTranslations: () => {
    const translations: Record<string, string> = {
      paid: "Paid",
      overdue: "Overdue",
      penaltyOnly: "Penalty only",
    };
    return (key: string) => translations[key] ?? key;
  },
}));

describe("StatusBadge", () => {
  it("renders the PENALTY_ONLY status with the translated label", () => {
    render(<StatusBadge status="PENALTY_ONLY" size="sm" />);
    expect(screen.getByText("Penalty only")).toBeInTheDocument();
  });

  it("forwards data-testid so e2e selectors keep working", () => {
    render(
      <StatusBadge
        status="PENALTY_ONLY"
        size="sm"
        data-testid="penalty-only-badge"
      />,
    );
    expect(screen.getByTestId("penalty-only-badge")).toBeInTheDocument();
  });

  it("gives the PENALTY_ONLY badge an accessible status role and label", () => {
    render(<StatusBadge status="PENALTY_ONLY" />);
    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("aria-label", "Penalty only");
  });

  it("uses the danger variant styling for PENALTY_ONLY, same as other danger statuses", () => {
    const { container: penaltyContainer } = render(
      <StatusBadge status="PENALTY_ONLY" />,
    );
    const { container: overdueContainer } = render(
      <StatusBadge status="OVERDUE" />,
    );
    // Both map to the Badge "danger" variant — same background utility class.
    const penaltyClass = penaltyContainer.firstChild as HTMLElement;
    const overdueClass = overdueContainer.firstChild as HTMLElement;
    const sharedDangerClass = Array.from(overdueClass.classList).find((c) =>
      c.includes("status-danger"),
    );
    expect(sharedDangerClass).toBeDefined();
    expect(penaltyClass.classList.contains(sharedDangerClass!)).toBe(true);
  });

  it("still renders known pre-existing statuses unaffected", () => {
    render(<StatusBadge status="PAID" />);
    expect(screen.getByText("Paid")).toBeInTheDocument();
  });
});
