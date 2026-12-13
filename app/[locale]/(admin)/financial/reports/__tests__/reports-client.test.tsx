/**
 * Component tests for ReportsClient
 *
 * Tests cover the key interactive behaviors:
 * - Default date range (current year)
 * - Date validation and error handling
 * - Export button URL building for PDF and CSV
 * - Report type switching (budget-execution mode support)
 * - API error responses
 * - Translation mocking
 *
 * Run with: npx jest --runInBand --testMatch "reports-client.test.tsx"
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ReportsClient } from "../reports-client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

jest.mock("@/src/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

// Radix Select can't be driven in jsdom (pointer capture / portals), so swap
// it for a native <select> that keeps the trigger's id and aria-label. That
// lets the tests switch report type with fireEvent.change.
jest.mock("@/components/ui/select", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  type TriggerProps = { id?: string; "aria-label"?: string };
  const SelectTrigger = (_props: TriggerProps) => null;
  const SelectValue = () => null;
  const SelectContent = ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  );
  const SelectItem = ({
    value,
    children,
  }: {
    value: string;
    children: React.ReactNode;
  }) => <option value={value}>{children}</option>;
  const Select = ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: React.ReactNode;
  }) => {
    const trigger = React.Children.toArray(children).find(
      (child): child is React.ReactElement<TriggerProps> =>
        React.isValidElement(child) && child.type === SelectTrigger,
    );
    return (
      <select
        id={trigger?.props.id}
        aria-label={trigger?.props["aria-label"]}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      >
        {children}
      </select>
    );
  };
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
});

jest.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) => {
    const translations: Record<string, Record<string, string>> = {
      "financial.reports": {
        selectorTitle: "Report Selector",
      },
      "financial.reports.selector": {
        reportType: "Report Type",
        startDate: "Start Date",
        endDate: "End Date",
        fiscalYear: "Fiscal Year",
        quickPeriod: "Quick Period",
        thisMonth: "This Month",
        thisQuarter: "This Quarter",
        thisYear: "This Year",
        lastYear: "Last Year",
        generate: "Generate",
        generating: "Generating...",
      },
      "financial.reports.types": {
        balanceSheet: "Balance Sheet",
        paymentList: "Payment List",
        expenseList: "Expense List",
        budgetExecution: "Budget Execution",
      },
      "financial.reports.preview": {
        title: "Report Preview",
      },
      "financial.reports.preview.balanceSheet": {
        title: "Balance Sheet",
        revenue: "Revenue",
        ordinaryFees: "Ordinary Fees",
        extraordinaryFees: "Extraordinary Fees",
        reserveFundContributions: "Reserve Fund Contributions",
        penaltyIncome: "Penalty Income",
        adjustments: "Adjustments",
        totalRevenue: "Total Revenue",
        expenses: "Expenses",
        totalExpenses: "Total Expenses",
        netBalance: "Net Balance",
        reserveFundBalance: "Reserve Fund Balance",
      },
      "financial.reports.preview.paymentList": {
        noData: "No payments found",
        date: "Date",
        receiptNumber: "Receipt #",
        unit: "Unit",
        owner: "Owner",
        amount: "Amount",
        method: "Method",
        reference: "Reference",
        chargeKind: "Charge Kind",
      },
      "financial.reports.preview.expenseList": {
        noData: "No expenses found",
        date: "Date",
        category: "Category",
        supplier: "Supplier",
        description: "Description",
        amount: "Amount",
      },
      "financial.reports.preview.budgetExecution": {
        noCategories: "No budget categories found",
        categoryTitle: "Category Execution",
        category: "Category",
        planned: "Planned",
        actual: "Actual",
        variance: "Variance",
        percentUsed: "% Used",
        progress: "Progress",
        total: "Total",
        incomeTitle: "Income Summary",
        source: "Source",
        invoiced: "Invoiced",
        collected: "Collected",
        outstanding: "Outstanding",
        ordinary: "Ordinary Fees",
        extraordinary: "Extraordinary Fees",
        reserveFund: "Reserve Fund",
        penalties: "Penalties",
        totalCollected: "Total Collected",
        reserveFundTitle: "Reserve Fund",
        openingBalance: "Opening Balance",
        contributions: "Contributions",
        closingBalance: "Closing Balance",
        summaryTitle: "Summary",
        totalSpent: "Total Spent",
        netPosition: "Net Position",
      },
      "financial.reports.export": {
        pdf: "Export PDF",
        csv: "Export CSV",
      },
      "financial.reports.errors": {
        selectDates: "Please select both start and end dates",
        startBeforeEnd: "Start date must be before end date",
        fetchFailed: "Failed to fetch report",
      },
      "expenses.categories": {
        MAINTENANCE: "Maintenance",
        CLEANING: "Cleaning",
        INSURANCE: "Insurance",
        ELEVATOR: "Elevator",
        UTILITIES: "Utilities",
        ADMIN: "Administration",
        OTHER: "Other",
      },
    };
    return translations[namespace]?.[key] ?? key;
  },
}));

// Mock window.open
const mockWindowOpen = jest.fn();
Object.defineProperty(window, "open", {
  value: mockWindowOpen,
  writable: true,
});

// Mock fetch globally
let mockFetch: jest.Mock;

beforeEach(() => {
  mockFetch = jest.fn();
  global.fetch = mockFetch;
  mockWindowOpen.mockClear();
});

// Complete mock data for balance sheet
const mockBalanceSheetData = {
  revenue: {
    ordinaryFees: "5000",
    extraordinaryFees: "1000",
    reserveFundContributions: "500",
    penaltyIncome: "100",
    adjustments: "50",
    total: "6650",
  },
  expenses: [
    { category: "MAINTENANCE", amount: "2000" },
    { category: "UTILITIES", amount: "800" },
  ],
  totalExpenses: "2800",
  netBalance: "3850",
  reserveFundBalance: "500",
  startDate: "2026-01-01",
  endDate: "2026-12-31",
};

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

function getCurrentYearRange() {
  const now = new Date();
  return {
    start: `${now.getFullYear()}-01-01`,
    end: `${now.getFullYear()}-12-31`,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("ReportsClient", () => {
  const defaultProps = {
    locale: "pt",
  };

  describe("rendering", () => {
    it("renders the report selector section", () => {
      render(<ReportsClient {...defaultProps} />);
      expect(screen.getByText("Report Selector")).toBeInTheDocument();
    });

    it("renders report type selector with balance sheet as default", () => {
      render(<ReportsClient {...defaultProps} />);
      expect(screen.getByText("Balance Sheet")).toBeInTheDocument();
      expect(screen.getByLabelText("Report Type")).toBeInTheDocument();
    });

    it("renders the Generate button", () => {
      render(<ReportsClient {...defaultProps} />);
      expect(
        screen.getByRole("button", { name: "Generate" }),
      ).toBeInTheDocument();
    });

    it("renders quick period buttons when not in budget-execution mode", () => {
      render(<ReportsClient {...defaultProps} />);
      expect(
        screen.getByRole("button", { name: "This Month" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "This Quarter" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "This Year" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Last Year" }),
      ).toBeInTheDocument();
    });
  });

  describe("default date range", () => {
    it("renders with current year as default date range", () => {
      const range = getCurrentYearRange();
      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText(
        "Start Date",
      ) as HTMLInputElement;
      const endDateInput = screen.getByLabelText(
        "End Date",
      ) as HTMLInputElement;

      expect(startDateInput.value).toBe(range.start);
      expect(endDateInput.value).toBe(range.end);
    });
  });

  describe("date validation", () => {
    it("shows error when start date is empty", async () => {
      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText("Start Date");
      fireEvent.change(startDateInput, { target: { value: "" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(
          screen.getByText("Please select both start and end dates"),
        ).toBeInTheDocument();
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("shows error when end date is empty", async () => {
      render(<ReportsClient {...defaultProps} />);

      const endDateInput = screen.getByLabelText("End Date");
      fireEvent.change(endDateInput, { target: { value: "" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(
          screen.getByText("Please select both start and end dates"),
        ).toBeInTheDocument();
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("shows error when start date is after end date", async () => {
      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText("Start Date");
      const endDateInput = screen.getByLabelText("End Date");

      fireEvent.change(startDateInput, { target: { value: "2026-12-31" } });
      fireEvent.change(endDateInput, { target: { value: "2026-01-01" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(
          screen.getByText("Start date must be before end date"),
        ).toBeInTheDocument();
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("shows error when start date equals end date", async () => {
      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText("Start Date");
      const endDateInput = screen.getByLabelText("End Date");

      fireEvent.change(startDateInput, { target: { value: "2026-06-15" } });
      fireEvent.change(endDateInput, { target: { value: "2026-06-15" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(
          screen.getByText("Start date must be before end date"),
        ).toBeInTheDocument();
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe("export button URL building", () => {
    it("builds correct PDF export URL with selected dates for balance-sheet", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockBalanceSheetData,
      });

      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText("Start Date");
      const endDateInput = screen.getByLabelText("End Date");
      fireEvent.change(startDateInput, { target: { value: "2026-01-01" } });
      fireEvent.change(endDateInput, { target: { value: "2026-06-30" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/reports/balance?type=balance-sheet&startDate=2026-01-01&endDate=2026-06-30&format=json",
        );
      });

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Export PDF" }),
        ).toBeInTheDocument();
      });

      const pdfButton = screen.getByRole("button", { name: "Export PDF" });
      fireEvent.click(pdfButton);

      expect(mockWindowOpen).toHaveBeenCalledWith(
        "/api/reports/balance?type=balance-sheet&startDate=2026-01-01&endDate=2026-06-30&format=pdf",
        "_blank",
      );
    });

    it("builds correct CSV export URL with selected dates for balance-sheet", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockBalanceSheetData,
      });

      render(<ReportsClient {...defaultProps} />);

      const startDateInput = screen.getByLabelText("Start Date");
      const endDateInput = screen.getByLabelText("End Date");
      fireEvent.change(startDateInput, { target: { value: "2026-03-15" } });
      fireEvent.change(endDateInput, { target: { value: "2026-09-20" } });

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Export CSV" }),
        ).toBeInTheDocument();
      });

      const csvButton = screen.getByRole("button", { name: "Export CSV" });
      fireEvent.click(csvButton);

      expect(mockWindowOpen).toHaveBeenCalledWith(
        "/api/reports/balance?type=balance-sheet&startDate=2026-03-15&endDate=2026-09-20&format=csv",
        "_blank",
      );
    });
  });

  describe("report type switching", () => {
    const mockBudgetExecutionData = {
      fiscalYear: 2025,
      execution: {
        categories: [],
        totals: {
          totalPlanned: "0",
          totalSpent: "0",
          totalRemaining: "0",
          overallPercentUsed: 0,
        },
      },
      income: {
        ordinary: { invoiced: "0", collected: "0", outstanding: "0" },
        extraordinary: { invoiced: "0", collected: "0", outstanding: "0" },
        reserveFund: { invoiced: "0", collected: "0", outstanding: "0" },
        penalties: { charged: "0", collected: "0" },
        totalCollected: "0",
      },
      reserveFund: {
        openingBalance: "0",
        contributionsThisYear: "0",
        disbursements: "0",
        closingBalance: "0",
      },
    };

    function switchToBudgetExecution() {
      fireEvent.change(screen.getByLabelText("Report Type"), {
        target: { value: "budget-execution" },
      });
    }

    it("shows the fiscal-year input instead of the date range and quick periods", () => {
      render(<ReportsClient {...defaultProps} />);
      expect(screen.queryByLabelText("Fiscal Year")).not.toBeInTheDocument();

      switchToBudgetExecution();

      expect(screen.getByLabelText("Fiscal Year")).toBeInTheDocument();
      expect(screen.queryByLabelText("Start Date")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("End Date")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "This Year" }),
      ).not.toBeInTheDocument();
    });

    it("requests the budget-execution report by fiscal year and exports it", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockBudgetExecutionData,
      });
      render(<ReportsClient {...defaultProps} />);

      switchToBudgetExecution();
      fireEvent.change(screen.getByLabelText("Fiscal Year"), {
        target: { value: "2025" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/reports/balance?type=budget-execution&fiscalYear=2025&format=json",
        );
      });

      fireEvent.click(
        await screen.findByRole("button", { name: "Export CSV" }),
      );
      expect(mockWindowOpen).toHaveBeenCalledWith(
        "/api/reports/balance?type=budget-execution&fiscalYear=2025&format=csv",
        "_blank",
      );
    });

    it("rejects an invalid fiscal year without fetching", async () => {
      render(<ReportsClient {...defaultProps} />);

      switchToBudgetExecution();
      fireEvent.change(screen.getByLabelText("Fiscal Year"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeInTheDocument();
      });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("requests a list report with the selected date range", async () => {
      mockFetch.mockResolvedValue({ ok: true, json: async () => [] });
      render(<ReportsClient {...defaultProps} />);

      fireEvent.change(screen.getByLabelText("Report Type"), {
        target: { value: "payment-list" },
      });
      fireEvent.change(screen.getByLabelText("Start Date"), {
        target: { value: "2026-01-01" },
      });
      fireEvent.change(screen.getByLabelText("End Date"), {
        target: { value: "2026-03-31" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/reports/balance?type=payment-list&startDate=2026-01-01&endDate=2026-03-31&format=json",
        );
      });
    });
  });

  describe("API error handling", () => {
    it("shows error message when API returns non-ok status", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ error: "Internal server error" }),
      });

      render(<ReportsClient {...defaultProps} />);

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(screen.getByText("Internal server error")).toBeInTheDocument();
      });
    });

    it("shows HTTP status error when error field is missing", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({}),
      });

      render(<ReportsClient {...defaultProps} />);

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(screen.getByText("HTTP 404")).toBeInTheDocument();
      });
    });

    it("shows error when fetch fails", async () => {
      mockFetch.mockRejectedValue(new Error("Network error"));

      render(<ReportsClient {...defaultProps} />);

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(screen.getByText("Network error")).toBeInTheDocument();
      });
    });

    it("clears error message when generating a new report after an error", async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          json: async () => ({ error: "Server error" }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockBalanceSheetData,
        });

      render(<ReportsClient {...defaultProps} />);

      let generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(screen.getByText("Server error")).toBeInTheDocument();
      });

      generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        expect(screen.queryByText("Server error")).not.toBeInTheDocument();
        expect(screen.getByText("Report Preview")).toBeInTheDocument();
      });
    });
  });

  describe("translation mocking", () => {
    it("uses translation keys for all user-facing strings", () => {
      render(<ReportsClient {...defaultProps} />);

      expect(screen.getByText("Report Selector")).toBeInTheDocument();
      expect(screen.getByText("Balance Sheet")).toBeInTheDocument();
      expect(screen.getByText("Generate")).toBeInTheDocument();
      expect(screen.getByText("Start Date")).toBeInTheDocument();
      expect(screen.getByText("End Date")).toBeInTheDocument();
    });

    it("passes locale prop to report preview formatters", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockBalanceSheetData,
      });

      render(<ReportsClient {...defaultProps} />);

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(() => {
        // Balance sheet preview should render with the revenue section
        expect(screen.getByText("Revenue")).toBeInTheDocument();
        expect(screen.getByText("Ordinary Fees")).toBeInTheDocument();
      });
    });
  });

  describe("loading state", () => {
    it("shows loading text while generating report", async () => {
      mockFetch.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => {
              resolve({
                ok: true,
                json: async () => mockBalanceSheetData,
              });
            }, 100),
          ),
      );

      render(<ReportsClient {...defaultProps} />);

      const generateButton = screen.getByRole("button", { name: "Generate" });
      fireEvent.click(generateButton);

      await waitFor(
        () => {
          expect(
            screen.queryByRole("button", { name: "Generating..." }),
          ).toBeInTheDocument();
        },
        { timeout: 150 },
      );
    });
  });
});
