/**
 * Component tests for KPICard
 *
 * Covers #221: the trend indicator must not carry its own aria-label (it
 * duplicated the parent card's aria-label, causing a double screen-reader
 * announcement) and should be hidden from assistive tech via aria-hidden,
 * while the parent card's aria-label keeps describing the trend using a
 * translated string (not hardcoded English).
 */

import { render, screen } from "@testing-library/react";
import { KPICard } from "./KPICard";
import { Wallet } from "lucide-react";

jest.mock("next-intl", () => ({
  useTranslations: () => {
    const translations: Record<string, string> = {
      trendUp: "up {percentage}% from last month",
      trendDown: "down {percentage}% from last month",
    };
    return (key: string, vars?: Record<string, unknown>) => {
      const template = translations[key] ?? key;
      if (!vars) return template;
      return Object.entries(vars).reduce(
        (acc, [k, v]) => acc.replace(`{${k}}`, String(v)),
        template,
      );
    };
  },
}));

describe("KPICard", () => {
  it("does not put an aria-label on the trend indicator", () => {
    render(
      <KPICard
        icon={<Wallet size={20} />}
        label="Balance"
        value="€24,500"
        trend={{ percentage: 12, direction: "up" }}
      />,
    );
    const trendIndicator = screen.getByText("12%").parentElement;
    expect(trendIndicator).not.toHaveAttribute("aria-label");
  });

  it("marks the trend indicator aria-hidden so it isn't announced twice", () => {
    render(
      <KPICard
        icon={<Wallet size={20} />}
        label="Balance"
        value="€24,500"
        trend={{ percentage: 12, direction: "up" }}
      />,
    );
    const trendIndicator = screen.getByText("12%").parentElement;
    expect(trendIndicator).toHaveAttribute("aria-hidden", "true");
  });

  it("includes the translated trend text in the parent card's aria-label", () => {
    render(
      <KPICard
        icon={<Wallet size={20} />}
        label="Balance"
        value="€24,500"
        trend={{ percentage: 12, direction: "up" }}
      />,
    );
    const card = screen.getByRole("status");
    expect(card).toHaveAttribute(
      "aria-label",
      "Balance: €24,500, up 12% from last month",
    );
  });

  it("builds the down-trend aria-label from the translated string too", () => {
    render(
      <KPICard
        icon={<Wallet size={20} />}
        label="Overdue"
        value="€500"
        trend={{ percentage: 8, direction: "down" }}
      />,
    );
    const card = screen.getByRole("status");
    expect(card).toHaveAttribute(
      "aria-label",
      "Overdue: €500, down 8% from last month",
    );
  });

  it("renders without a trend indicator at all when no trend is given", () => {
    render(<KPICard icon={<Wallet size={20} />} label="Open" value={3} />);
    const card = screen.getByRole("status");
    expect(card).toHaveAttribute("aria-label", "Open: 3");
  });
});
