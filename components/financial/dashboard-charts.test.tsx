/**
 * Component tests for dashboard-charts
 *
 * Covers:
 * - #219: TopDebtorsList's "Penalty only" badge must render through the
 *   shared StatusBadge component instead of a raw inline <span>.
 * - #220: ExpensesByCategoryChart's legend and accessible data table must
 *   show translated category names (not the raw Prisma enum), with a
 *   defensive fallback for unknown categories.
 */

import { render, screen, within } from "@testing-library/react";
import {
  TopDebtorsList,
  ExpensesByCategoryChart,
  type TopDebtorData,
  type ExpensesByCategoryData,
} from "./dashboard-charts";

// jsdom has no ResizeObserver; recharts' ResponsiveContainer needs one to
// mount. The legend/table content under test don't depend on actual chart
// measurements, so a no-op stub is enough.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = ResizeObserverStub;

jest.mock("@/src/navigation", () => ({
  Link: ({
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}));

jest.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => {
    const dict: Record<string, Record<string, string>> = {
      "dashboard.topDebtors": {
        title: "Top Debtors",
        viewAll: "View all outstanding",
        noDebtors: "No outstanding charges",
        unit: "Unit",
      },
      "dashboard.kpi": {
        charges: "{count} charges",
      },
      "common.status": {
        penaltyOnly: "Penalty only",
      },
      "dashboard.expensesByCategory": {
        title: "Expenses by Category",
        total: "Total",
        tableCaption: "Data table: Expenses by Category",
        category: "Category",
        amount: "Amount",
        percentage: "Percentage",
        emptyState: "No expenses recorded ({total})",
      },
      "expenses.categories": {
        MAINTENANCE: "Manutenção",
        CLEANING: "Limpeza",
        INSURANCE: "Seguro",
        ELEVATOR: "Elevador",
        UTILITIES: "Utilidades",
        ADMIN: "Administração",
        OTHER: "Outro",
      },
    };
    const table = dict[namespace ?? ""] ?? {};
    const fn = (key: string, vars?: Record<string, unknown>) => {
      let template = table[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          template = template.replace(`{${k}}`, String(v));
        }
      }
      return template;
    };
    fn.has = (key: string) => key in table;
    return fn;
  },
}));

describe("TopDebtorsList", () => {
  const baseDebtor: TopDebtorData = {
    unitId: "unit-1",
    unitName: "3A",
    ownerName: "Maria Silva",
    totalOutstanding: 150,
    chargeCount: 2,
    allChargesArePenalty: true,
  };

  it("renders the penalty-only badge through StatusBadge (status role + translated text)", () => {
    render(<TopDebtorsList debtors={[baseDebtor]} locale="en" />);
    const badge = screen.getByTestId("penalty-only-badge");
    expect(badge).toHaveAttribute("role", "status");
    expect(within(badge).getByText("Penalty only")).toBeInTheDocument();
  });

  it("does not render the badge when not all charges are penalties", () => {
    render(
      <TopDebtorsList
        debtors={[{ ...baseDebtor, allChargesArePenalty: false }]}
        locale="en"
      />,
    );
    expect(screen.queryByTestId("penalty-only-badge")).not.toBeInTheDocument();
  });

  it("links each debtor row to /units/{unitId}", () => {
    render(<TopDebtorsList debtors={[baseDebtor]} locale="en" />);
    // The debtor row should contain a link to the unit detail page
    const link = screen.getByRole("link", { name: /Unit 3A — Maria Silva/ });
    expect(link).toHaveAttribute("href", "/units/unit-1");
  });

  it("links the 'view all' button to /units", () => {
    render(<TopDebtorsList debtors={[baseDebtor]} locale="en" />);
    const viewAllLink = screen.getByRole("link", {
      name: /View all outstanding/,
    });
    expect(viewAllLink).toHaveAttribute("href", "/units");
  });
});

describe("ExpensesByCategoryChart", () => {
  const data: ExpensesByCategoryData[] = [
    { category: "MAINTENANCE", total: 500, percentage: 60 },
    { category: "CLEANING", total: 300, percentage: 40 },
  ];

  it("shows translated category names, not the raw enum, anywhere on the chart", () => {
    render(<ExpensesByCategoryChart data={data} locale="pt" />);
    // Appears in both the legend and the accessible table.
    expect(screen.getAllByText("Manutenção").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Limpeza").length).toBeGreaterThan(0);
    expect(screen.queryByText("MAINTENANCE")).not.toBeInTheDocument();
    expect(screen.queryByText("CLEANING")).not.toBeInTheDocument();
  });

  it("shows translated category names in the accessible data table", () => {
    render(<ExpensesByCategoryChart data={data} locale="pt" />);
    const table = screen.getByRole("table");
    expect(within(table).getByText("Manutenção")).toBeInTheDocument();
    expect(within(table).getByText("Limpeza")).toBeInTheDocument();
  });

  it("falls back to the raw enum value for an unknown category instead of crashing", () => {
    render(
      <ExpensesByCategoryChart
        data={[{ category: "UNKNOWN_CATEGORY", total: 100, percentage: 100 }]}
        locale="pt"
      />,
    );
    expect(screen.getAllByText("UNKNOWN_CATEGORY").length).toBeGreaterThan(0);
  });
});
