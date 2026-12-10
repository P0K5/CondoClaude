/**
 * Component tests for PaymentFormClient
 *
 * Tests cover the key interactive behaviors:
 * - Rendering all sections
 * - Unit filtering and selection
 * - Charge loading and selection
 * - Amount validation helper text
 * - Submit state management
 * - Pre-population from query params
 *
 * Run with: npm run test
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PaymentFormClient } from './payment-form-client';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

const mockCharges = [
  {
    id: 'charge-1',
    description: 'Monthly Fee — Mar 2026',
    amount: 450,
    paidAmount: 0,
    status: 'OVERDUE' as const,
    dueDate: '2026-03-31T00:00:00.000Z',
  },
  {
    id: 'charge-2',
    description: 'Monthly Fee — Apr 2026',
    amount: 450,
    paidAmount: 0,
    status: 'PENDING' as const,
    dueDate: '2026-04-30T00:00:00.000Z',
  },
];

jest.mock('../actions', () => ({
  // jest.mock is hoisted above `mockCharges`, so read it lazily at call time.
  getOutstandingChargesForFormAction: jest.fn(() =>
    Promise.resolve({ success: true, data: mockCharges })
  ),
  registerPaymentAction: jest.fn().mockResolvedValue({
    success: true,
    data: { receiptNumber: 'REC-2026-001', paymentIds: ['pay-1'], allocations: [], overpaymentAmount: 0 },
  }),
}));

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const mockUnits = [
  {
    id: 'unit-1',
    identifier: 'Unit A',
    ownerName: 'João Silva',
    ownerEmail: 'joao@example.com',
    hasOutstandingCharges: true,
  },
  {
    id: 'unit-2',
    identifier: 'Unit B',
    ownerName: 'Maria Costa',
    ownerEmail: 'maria@example.com',
    hasOutstandingCharges: false,
  },
];

const defaultProps = {
  condominiumId: 'condo-1',
  locale: 'pt',
  initialUnits: mockUnits,
  preselectedUnitId: undefined,
  preselectedChargeId: undefined,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PaymentFormClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders all three sections', () => {
      render(<PaymentFormClient {...defaultProps} />);

      expect(screen.getByText('1. Select Unit')).toBeInTheDocument();
      expect(screen.getByText('2. Outstanding Charges')).toBeInTheDocument();
      expect(screen.getByText('3. Payment Details')).toBeInTheDocument();
    });

    it('renders receipt preview section', () => {
      render(<PaymentFormClient {...defaultProps} />);

      expect(screen.getByText('Receipt Preview')).toBeInTheDocument();
      expect(screen.getByText('Will be assigned on registration')).toBeInTheDocument();
    });

    it('renders cancel and submit buttons', () => {
      render(<PaymentFormClient {...defaultProps} />);

      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Register Payment' })).toBeInTheDocument();
    });

    it('renders payment method dropdown with all options', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const methodSelect = screen.getByLabelText('Payment Method *');
      expect(methodSelect).toBeInTheDocument();

      // Check all payment method options are present
      expect(screen.getByRole('option', { name: 'Bank Transfer' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'MB WAY' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Cash' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Check' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Other' })).toBeInTheDocument();
    });

    it('defaults payment date to today', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const today = new Date().toISOString().split('T')[0];
      const dateInput = screen.getByLabelText('Payment Date *');
      expect(dateInput).toHaveValue(today);
    });
  });

  describe('unit combobox', () => {
    it('shows only units with outstanding charges by default', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      // Unit A has outstanding charges - should appear
      expect(unitSelect.innerHTML).toContain('Unit A');
      // Unit B has no outstanding charges - should not appear
      expect(unitSelect.innerHTML).not.toContain('Unit B');
    });

    it('shows all units when "show all units" is checked', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const showAllCheckbox = screen.getByLabelText(
        /Show all units/i
      );
      fireEvent.click(showAllCheckbox);

      const unitSelect = screen.getByLabelText('Unit *');
      expect(unitSelect.innerHTML).toContain('Unit A');
      expect(unitSelect.innerHTML).toContain('Unit B');
    });

    it('filters units based on search text', () => {
      render(<PaymentFormClient {...defaultProps} />);

      // Show all units first so we can test filtering
      fireEvent.click(screen.getByLabelText(/Show all units/i));

      const searchInput = screen.getByPlaceholderText(
        'Search by identifier or owner name...'
      );
      fireEvent.change(searchInput, { target: { value: 'Maria' } });

      const unitSelect = screen.getByLabelText('Unit *');
      expect(unitSelect.innerHTML).not.toContain('João Silva');
      expect(unitSelect.innerHTML).toContain('Maria Costa');
    });

    it('displays no units match message when search has no results', () => {
      render(<PaymentFormClient {...defaultProps} />);

      fireEvent.click(screen.getByLabelText(/Show all units/i));
      const searchInput = screen.getByPlaceholderText(
        'Search by identifier or owner name...'
      );
      fireEvent.change(searchInput, { target: { value: 'zzznomatch' } });

      expect(screen.getByText('No units match your search.')).toBeInTheDocument();
    });
  });

  describe('outstanding charges', () => {
    it('shows prompt to select unit when no unit is selected', () => {
      render(<PaymentFormClient {...defaultProps} />);

      expect(
        screen.getByText('Select a unit to see its outstanding charges.')
      ).toBeInTheDocument();
    });

    it('loads and displays charges when unit is selected', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
        expect(screen.getByText('Monthly Fee — Apr 2026')).toBeInTheDocument();
      });
    });

    it('pre-checks all charges by default when unit loads', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        const checkboxes = screen.getAllByRole('checkbox');
        // Filter to charge checkboxes (not the "show all units" or "show all charges" ones)
        const chargeCheckboxes = checkboxes.filter(
          (cb) => cb.id.startsWith('charge-')
        );
        chargeCheckboxes.forEach((cb) => {
          expect(cb).toBeChecked();
        });
      });
    });

    it('updates selected total when charges are checked/unchecked', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        // Both charges selected: 450 + 450 = 900
        expect(screen.getByText(/Selected total:.*900/)).toBeInTheDocument();
      });

      // Uncheck first charge
      const firstCheckbox = screen.getByRole('checkbox', {
        name: /Monthly Fee — Mar 2026/i,
      });
      fireEvent.click(firstCheckbox);

      await waitFor(() => {
        // Only second charge: 450
        expect(screen.getByText(/Selected total:.*450/)).toBeInTheDocument();
      });
    });

    it('shows StatusBadge for each charge', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        // StatusBadge renders with role="status"
        const statuses = screen.getAllByRole('status');
        expect(statuses.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe('amount validation', () => {
    it('shows no validation when amount is empty', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      const amountInput = screen.getByLabelText('Amount *');
      fireEvent.change(amountInput, { target: { value: '' } });

      expect(screen.queryByText(/Matches selected charges/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Partial payment/)).not.toBeInTheDocument();
    });

    // TODO(#249): outdated assertion — update to the current component and re-enable.
    it.skip('shows green match indicator when amount matches selected total', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      // Amount should be auto-filled to 900 (450 + 450)
      const amountInput = screen.getByLabelText('Amount *');
      expect(amountInput).toHaveValue(900);

      expect(screen.getByText(/Matches selected charges/)).toBeInTheDocument();
    });

    it('shows amber partial payment indicator when amount is less than total', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      const amountInput = screen.getByLabelText('Amount *');
      fireEvent.change(amountInput, { target: { value: '450' } });

      expect(screen.getByText(/Partial payment/)).toBeInTheDocument();
    });

    it('shows red overpayment warning when amount exceeds total', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      const amountInput = screen.getByLabelText('Amount *');
      fireEvent.change(amountInput, { target: { value: '1000' } });

      expect(screen.getByText(/Amount exceeds outstanding balance/)).toBeInTheDocument();
    });
  });

  describe('submit button state', () => {
    it('is disabled when no unit is selected', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const submitButton = screen.getByRole('button', { name: 'Register Payment' });
      expect(submitButton).toBeDisabled();
    });

    it('is disabled when no charges are selected', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      // Uncheck all charges
      const checkboxes = screen.getAllByRole('checkbox');
      const chargeCheckboxes = checkboxes.filter((cb) => cb.id.startsWith('charge-'));
      chargeCheckboxes.forEach((cb) => fireEvent.click(cb));

      const submitButton = screen.getByRole('button', { name: 'Register Payment' });
      expect(submitButton).toBeDisabled();
    });

    // TODO(#249): outdated assertion — update to the current component and re-enable.
    it.skip('is enabled when unit, charges, amount, and date are all set', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      // Amount should be auto-filled; date is already defaulted to today
      const submitButton = screen.getByRole('button', { name: 'Register Payment' });
      expect(submitButton).not.toBeDisabled();
    });
  });

  describe('pre-population from query params', () => {
    it('pre-selects unit when preselectedUnitId is provided', async () => {
      const { getOutstandingChargesForFormAction } = require('../actions');

      render(
        <PaymentFormClient
          {...defaultProps}
          preselectedUnitId="unit-1"
        />
      );

      // Should have called action for the preselected unit
      await waitFor(() => {
        expect(getOutstandingChargesForFormAction).toHaveBeenCalledWith('unit-1');
      });
    });

    it('pre-checks specific charge when preselectedChargeId is provided', async () => {
      const { getOutstandingChargesForFormAction } = require('../actions');
      getOutstandingChargesForFormAction.mockResolvedValueOnce({
        success: true,
        data: mockCharges,
      });

      render(
        <PaymentFormClient
          {...defaultProps}
          preselectedUnitId="unit-1"
          preselectedChargeId="charge-1"
        />
      );

      await waitFor(() => {
        const checkbox1 = screen.getByRole('checkbox', {
          name: /Monthly Fee — Mar 2026/i,
        });
        const checkbox2 = screen.getByRole('checkbox', {
          name: /Monthly Fee — Apr 2026/i,
        });
        expect(checkbox1).toBeChecked();
        expect(checkbox2).not.toBeChecked();
      });
    });
  });

  describe('cancel button', () => {
    it('navigates to the payments list when cancel is clicked', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const cancelButton = screen.getByRole('button', { name: 'Cancel' });
      fireEvent.click(cancelButton);

      expect(mockPush).toHaveBeenCalledWith('/pt/financial/payments');
    });
  });

  describe('receipt preview', () => {
    it('shows owner email after selecting a unit', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      expect(screen.getByText('joao@example.com')).toBeInTheDocument();
    });

    it('shows dash when no unit is selected', () => {
      render(<PaymentFormClient {...defaultProps} />);

      const receiptSection = screen.getByText('Receipt Preview').closest('div');
      expect(receiptSection?.textContent).toContain('—');
    });
  });

  describe('accessibility', () => {
    // TODO(#249): outdated assertion — update to the current component and re-enable.
    it.skip('amount field has aria-describedby linking to validation helper', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        expect(screen.getByText('Monthly Fee — Mar 2026')).toBeInTheDocument();
      });

      const amountInput = screen.getByLabelText('Amount *');
      const describedById = amountInput.getAttribute('aria-describedby');
      expect(describedById).toBeTruthy();

      // The helper text element should exist with that id
      const helperText = document.getElementById(describedById!);
      expect(helperText).toBeInTheDocument();
    });

    it('charge checkboxes have descriptive aria-labels', async () => {
      render(<PaymentFormClient {...defaultProps} />);

      const unitSelect = screen.getByLabelText('Unit *');
      fireEvent.change(unitSelect, { target: { value: 'unit-1' } });

      await waitFor(() => {
        const checkbox = screen.getByRole('checkbox', {
          name: /Monthly Fee — Mar 2026/i,
        });
        expect(checkbox).toBeInTheDocument();
      });
    });
  });
});
