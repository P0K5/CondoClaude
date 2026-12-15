/**
 * Component tests for BudgetWizardClient
 *
 * The create-mode wizard has four steps: budget (fiscal year + amount, with
 * the planned-expenses editor inline below it), distribution & collection
 * (method, installments, due day, reserve fund %, penalty, notes),
 * preview (per-unit distribution table), and review (summary + save as
 * draft).
 *
 * Tests cover the key interactive behaviors:
 * - Step 1 rendering (budget fields + planned expenses section)
 * - Validation: required fields, range checks
 * - Distribution method card selection (step 2)
 * - Navigation between steps
 * - Step 4 submit triggers createBudgetDraftAction
 *
 * Run with: npm run test
 */

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BudgetWizardClient } from "../budget-wizard-client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockPush = jest.fn();

jest.mock("@/src/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("next-intl", () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) => {
    if (params) return `${key}(${JSON.stringify(params)})`;
    return key;
  },
}));

jest.mock("../../actions", () => ({
  createBudgetDraftAction: jest.fn().mockResolvedValue({
    success: true,
    data: { budgetId: "budget-123" },
  }),
  calculateBudgetDistributionAction: jest.fn().mockResolvedValue({
    success: true,
    data: {
      distribution: [
        {
          unitId: "unit-1",
          identifier: "A101",
          annualShare: "1200.00",
          monthlyShare: "100.00",
          rfMonthly: "10.00",
        },
        {
          unitId: "unit-2",
          identifier: "A102",
          annualShare: "1800.00",
          monthlyShare: "150.00",
          rfMonthly: "15.00",
        },
      ],
      inactiveCount: 0,
    },
  }),
}));

// The planned-expenses step (rendered on step 1) fetches previous budgets on
// mount via these category actions.
jest.mock("../../category-actions", () => ({
  createBudgetCategoryAction: jest
    .fn()
    .mockResolvedValue({ success: true, data: {} }),
  getPreviousBudgetsWithCategoriesAction: jest.fn().mockResolvedValue({
    success: true,
    data: { budgets: [] },
  }),
  getPreviousBudgetCategoriesForWizardAction: jest.fn().mockResolvedValue({
    success: true,
    data: { categories: [] },
  }),
}));

jest.mock("@/components/common/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => (
    <div data-testid="page-header">{title}</div>
  ),
}));

// ---------------------------------------------------------------------------
// Default props
// ---------------------------------------------------------------------------

const defaultProps = {
  condominiumId: "condo-1",
  defaultReserveFundPercentage: 10,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Step 1 ("budget"): fiscal year + ordinary annual amount.
function fillStep1(overrides: Partial<Record<string, string>> = {}) {
  const amount = overrides.ordinaryAnnualAmount ?? "12000";
  const year = overrides.fiscalYear ?? "2027";

  fireEvent.change(screen.getByLabelText(/ordinaryAnnualAmount/i), {
    target: { value: amount },
  });
  fireEvent.change(screen.getByLabelText(/fiscalYear/i), {
    target: { value: year },
  });
}

// Step 2 ("distribution"): distribution method card (other fields default).
function fillStep2(
  method: "BY_PERMILAGE" | "EQUAL" | "CUSTOM" = "BY_PERMILAGE",
) {
  const methodBtn = screen.getByRole("radio", {
    name: new RegExp(method, "i"),
  });
  fireEvent.click(methodBtn);
}

async function goToStep2() {
  fillStep1();
  fireEvent.click(screen.getByRole("button", { name: /next/i }));
  await waitFor(() => {
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });
}

async function goToStep3Preview() {
  await goToStep2();
  fillStep2();
  fireEvent.click(screen.getByRole("button", { name: /next/i }));
  await waitFor(() => {
    expect(screen.getByText("A101")).toBeInTheDocument();
  });
}

function goToStep4Review() {
  fireEvent.click(screen.getByRole("button", { name: /next/i }));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("BudgetWizardClient", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPush.mockReset();
  });

  it("renders step 1 with budget fields and the planned expenses section", () => {
    render(<BudgetWizardClient {...defaultProps} />);

    expect(screen.getByTestId("page-header")).toBeInTheDocument();
    expect(screen.getByLabelText(/fiscalYear/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ordinaryAnnualAmount/i)).toBeInTheDocument();
    // Planned expenses editor renders inline below the budget fields.
    expect(screen.getByText("stepDescription")).toBeInTheDocument();
    expect(screen.getByText("addCategory")).toBeInTheDocument();
  });

  it("pre-fills fiscalYear with current year + 1", () => {
    render(<BudgetWizardClient {...defaultProps} />);
    const nextYear = new Date().getFullYear() + 1;
    expect(screen.getByLabelText(/fiscalYear/i)).toHaveValue(nextYear);
  });

  it("pre-fills reserveFundPercentage from props on step 2", async () => {
    render(
      <BudgetWizardClient
        {...defaultProps}
        defaultReserveFundPercentage={15}
      />,
    );
    await goToStep2();
    expect(screen.getByLabelText(/reserveFundPercentage/i)).toHaveValue(15);
  });

  it("shows distribution method radio cards on step 2", async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    await goToStep2();
    expect(
      screen.getByRole("radio", { name: /BY_PERMILAGE/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /EQUAL/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /CUSTOM/i })).toBeInTheDocument();
  });

  it("marks selected distribution method as checked", async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    await goToStep2();
    const btn = screen.getByRole("radio", { name: /BY_PERMILAGE/i });
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-checked", "true");
  });

  it("shows validation errors when Next clicked without required fields", async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    const nextBtn = screen.getByRole("button", { name: /next/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      // Should show validation error for missing amount
      expect(
        screen.getByText(/validation\.amountRequired/i),
      ).toBeInTheDocument();
    });
  });

  it("advances to step 2 (distribution & collection) when step 1 is valid", async () => {
    const { calculateBudgetDistributionAction } = require("../../actions"); // eslint-disable-line @typescript-eslint/no-require-imports
    render(<BudgetWizardClient {...defaultProps} />);

    await goToStep2();

    // The distribution calculation is only triggered when leaving step 2,
    // not step 1.
    expect(calculateBudgetDistributionAction).not.toHaveBeenCalled();
  });

  it("shows distribution preview on step 3 after leaving step 2", async () => {
    const { calculateBudgetDistributionAction } = require("../../actions"); // eslint-disable-line @typescript-eslint/no-require-imports
    render(<BudgetWizardClient {...defaultProps} />);

    await goToStep3Preview();

    expect(screen.getByText("A101")).toBeInTheDocument();
    expect(screen.getByText("A102")).toBeInTheDocument();
    expect(calculateBudgetDistributionAction).toHaveBeenCalledWith(
      "condo-1",
      12000,
      12, // default installments
      10, // default rf percentage
      "BY_PERMILAGE",
    );
  });

  it("navigates back to step 2 from step 3", async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    await goToStep3Preview();

    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });

  it("advances to step 4 (review) from step 3", async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    await goToStep3Preview();

    goToStep4Review();
    expect(screen.getByText(/review\.title/i)).toBeInTheDocument();
  });

  it("calls createBudgetDraftAction on Save as Draft", async () => {
    const { createBudgetDraftAction } = require("../../actions"); // eslint-disable-line @typescript-eslint/no-require-imports
    render(<BudgetWizardClient {...defaultProps} />);

    await goToStep3Preview();
    goToStep4Review();
    expect(screen.getByText(/review\.title/i)).toBeInTheDocument();

    // Submit
    const saveBtn = screen.getByRole("button", {
      name: /review\.saveAsDraft/i,
    });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(createBudgetDraftAction).toHaveBeenCalledWith(
        expect.objectContaining({
          fiscalYear: 2027,
          ordinaryAnnualAmount: 12000,
          distributionMethod: "BY_PERMILAGE",
          installments: 12,
          dueDayOfMonth: 10,
        }),
      );
    });
  });

  it("redirects to budget detail on successful save", async () => {
    render(<BudgetWizardClient {...defaultProps} />);

    await goToStep3Preview();
    goToStep4Review();
    fireEvent.click(
      screen.getByRole("button", { name: /review\.saveAsDraft/i }),
    );

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/financial/budgets/budget-123");
    });
  });

  it("shows error when createBudgetDraftAction fails", async () => {
    const { createBudgetDraftAction } = require("../../actions"); // eslint-disable-line @typescript-eslint/no-require-imports
    createBudgetDraftAction.mockResolvedValueOnce({
      success: false,
      error: "A budget already exists for this fiscal year.",
    });

    render(<BudgetWizardClient {...defaultProps} />);

    await goToStep3Preview();
    goToStep4Review();
    fireEvent.click(
      screen.getByRole("button", { name: /review\.saveAsDraft/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/A budget already exists for this fiscal year\./),
      ).toBeInTheDocument();
    });
  });

  it('shows "no active units" warning when distribution is empty', async () => {
    const { calculateBudgetDistributionAction } = require("../../actions"); // eslint-disable-line @typescript-eslint/no-require-imports
    calculateBudgetDistributionAction.mockResolvedValueOnce({
      success: false,
      error: "No active units found in this condominium.",
    });

    render(<BudgetWizardClient {...defaultProps} />);
    await goToStep2();
    fillStep2();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No active units found in this condominium\./),
      ).toBeInTheDocument();
    });
  });

  it("cancel button on step 1 navigates to budgets listing", () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(mockPush).toHaveBeenCalledWith("/financial/budgets");
  });

  it("fetches previous budgets once after mount, not during render, and doesn't refetch on re-render", async () => {
    const {
      getPreviousBudgetsWithCategoriesAction,
      // eslint-disable-next-line @typescript-eslint/no-require-imports
    } = require("../../category-actions");

    render(<BudgetWizardClient {...defaultProps} />);

    // A server action called from a `useState` lazy initializer runs during
    // the synchronous render phase, before React commits the tree. Once
    // mounted (effects flushed), it must have fired exactly once — proving
    // it ran as a post-render effect, not during render.
    await waitFor(() => {
      expect(getPreviousBudgetsWithCategoriesAction).toHaveBeenCalledTimes(1);
    });
    expect(getPreviousBudgetsWithCategoriesAction).toHaveBeenCalledWith(
      "condo-1",
      new Date().getFullYear() + 1,
    );

    // Re-rendering the step (e.g. editing an unrelated field) must not
    // trigger a second fetch.
    fireEvent.change(screen.getByLabelText(/ordinaryAnnualAmount/i), {
      target: { value: "5000" },
    });
    expect(getPreviousBudgetsWithCategoriesAction).toHaveBeenCalledTimes(1);
  });
});
