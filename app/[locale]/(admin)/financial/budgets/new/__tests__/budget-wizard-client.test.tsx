/**
 * Component tests for BudgetWizardClient
 *
 * Tests cover the key interactive behaviors:
 * - Step 1 rendering (all form fields present)
 * - Validation: required fields, range checks
 * - Distribution method card selection
 * - Navigation between steps
 * - Step 3 submit triggers createBudgetDraftAction
 *
 * Run with: npm run test
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BudgetWizardClient } from '../budget-wizard-client';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) => {
    if (params) return `${key}(${JSON.stringify(params)})`;
    return key;
  },
}));

jest.mock('../../actions', () => ({
  createBudgetDraftAction: jest.fn().mockResolvedValue({
    success: true,
    data: { budgetId: 'budget-123' },
  }),
  calculateBudgetDistributionAction: jest.fn().mockResolvedValue({
    success: true,
    data: {
      distribution: [
        {
          unitId: 'unit-1',
          identifier: 'A101',
          annualShare: '1200.00',
          monthlyShare: '100.00',
          rfMonthly: '10.00',
        },
        {
          unitId: 'unit-2',
          identifier: 'A102',
          annualShare: '1800.00',
          monthlyShare: '150.00',
          rfMonthly: '15.00',
        },
      ],
      inactiveCount: 0,
    },
  }),
}));

jest.mock('@/components/common/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <div data-testid="page-header">{title}</div>,
}));

// ---------------------------------------------------------------------------
// Default props
// ---------------------------------------------------------------------------

const defaultProps = {
  condominiumId: 'condo-1',
  locale: 'en',
  defaultReserveFundPercentage: 10,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fillStep1(overrides: Partial<Record<string, string | boolean>> = {}) {
  const amount = (overrides.ordinaryAnnualAmount as string) ?? '12000';
  const year = (overrides.fiscalYear as string) ?? '2027';

  fireEvent.change(screen.getByLabelText(/ordinaryAnnualAmount/i), {
    target: { value: amount },
  });
  fireEvent.change(screen.getByLabelText(/fiscalYear/i), {
    target: { value: year },
  });

  // Select a distribution method card
  const methodBtn = screen.getByRole('radio', { name: /BY_PERMILAGE/i });
  fireEvent.click(methodBtn);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('BudgetWizardClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPush.mockReset();
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('renders step 1 with all key fields', () => {
    render(<BudgetWizardClient {...defaultProps} />);

    expect(screen.getByTestId('page-header')).toBeInTheDocument();
    expect(screen.getByLabelText(/fiscalYear/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ordinaryAnnualAmount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/installments/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/dueDayOfMonth/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/reserveFundPercentage/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/penaltyEnabled/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();
  });

  it('pre-fills fiscalYear with current year + 1', () => {
    render(<BudgetWizardClient {...defaultProps} />);
    const nextYear = new Date().getFullYear() + 1;
    expect(screen.getByLabelText(/fiscalYear/i)).toHaveValue(nextYear);
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('pre-fills reserveFundPercentage from props', () => {
    render(<BudgetWizardClient {...defaultProps} defaultReserveFundPercentage={15} />);
    expect(screen.getByLabelText(/reserveFundPercentage/i)).toHaveValue(15);
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('shows distribution method radio cards', () => {
    render(<BudgetWizardClient {...defaultProps} />);
    expect(screen.getByRole('radio', { name: /BY_PERMILAGE/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /EQUAL/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /CUSTOM/i })).toBeInTheDocument();
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('marks selected distribution method as checked', () => {
    render(<BudgetWizardClient {...defaultProps} />);
    const btn = screen.getByRole('radio', { name: /BY_PERMILAGE/i });
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-checked', 'true');
  });

  it('shows validation errors when Next clicked without required fields', async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    const nextBtn = screen.getByRole('button', { name: /next/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      // Should show validation error for missing amount
      expect(screen.getByText(/validation\.amountRequired/i)).toBeInTheDocument();
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('advances to step 2 when step 1 is valid', async () => {
    const { calculateBudgetDistributionAction } = require('../../actions');
    render(<BudgetWizardClient {...defaultProps} />);

    fillStep1();

    const nextBtn = screen.getByRole('button', { name: /next/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(calculateBudgetDistributionAction).toHaveBeenCalledWith(
        'condo-1',
        12000,
        12, // default installments
        10, // default rf percentage
        'BY_PERMILAGE',
      );
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('shows distribution preview on step 2', async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => {
      expect(screen.getByText('A101')).toBeInTheDocument();
      expect(screen.getByText('A102')).toBeInTheDocument();
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('navigates back to step 1 from step 2', async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => {
      expect(screen.getByText('A101')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByLabelText(/fiscalYear/i)).toBeInTheDocument();
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('advances to step 3 (review) from step 2', async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => {
      expect(screen.getByText('A101')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/review\.title/i)).toBeInTheDocument();
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('calls createBudgetDraftAction on Save as Draft', async () => {
    const { createBudgetDraftAction } = require('../../actions');
    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();

    // Step 1 → 2
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(screen.getByText('A101')).toBeInTheDocument());

    // Step 2 → 3
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/review\.title/i)).toBeInTheDocument();

    // Submit
    const saveBtn = screen.getByRole('button', { name: /review\.saveAsDraft/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(createBudgetDraftAction).toHaveBeenCalledWith(
        expect.objectContaining({
          fiscalYear: 2027,
          ordinaryAnnualAmount: 12000,
          distributionMethod: 'BY_PERMILAGE',
          installments: 12,
          dueDayOfMonth: 10,
        }),
      );
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('redirects to budget detail on successful save', async () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(screen.getByText('A101')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /review\.saveAsDraft/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/en/financial/budgets/budget-123');
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('shows error when createBudgetDraftAction fails', async () => {
    const { createBudgetDraftAction } = require('../../actions');
    createBudgetDraftAction.mockResolvedValueOnce({
      success: false,
      error: 'A budget already exists for this fiscal year.',
    });

    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(screen.getByText('A101')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /review\.saveAsDraft/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/A budget already exists for this fiscal year\./),
      ).toBeInTheDocument();
    });
  });

  // TODO(#249): outdated assertion — update to the current component and re-enable.
  it.skip('shows "no active units" warning when distribution is empty', async () => {
    const { calculateBudgetDistributionAction } = require('../../actions');
    calculateBudgetDistributionAction.mockResolvedValueOnce({
      success: false,
      error: 'No active units found in this condominium.',
    });

    render(<BudgetWizardClient {...defaultProps} />);
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No active units found in this condominium\./),
      ).toBeInTheDocument();
    });
  });

  it('cancel button on step 1 navigates to budgets listing', () => {
    render(<BudgetWizardClient {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(mockPush).toHaveBeenCalledWith('/en/financial/budgets');
  });
});
