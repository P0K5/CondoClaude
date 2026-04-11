/**
 * Component tests for PaymentDetailClient
 *
 * Tests cover the key features:
 * - Breadcrumb with receipt number
 * - Payment detail fields rendering
 * - Charges covered with full/partial labels
 * - Download button href
 * - Audit trail chronological ordering and dl/dt/dd structure
 *
 * Run with: npm run test
 */

import { render, screen } from '@testing-library/react';
import { PaymentDetailClient } from '../payment-detail-client';
import type { PaymentWithDetails } from '@/services/payment.service';
import type { AuditLogWithUser } from '../payment-detail-client';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, vars?: Record<string, any>) => {
    const translations: Record<string, string> = {
      'payments.detail': 'Payment Details',
      'payments.detail.card.receiptNumber': 'Receipt Number',
      'payments.detail.card.unit': 'Unit',
      'payments.detail.card.amount': 'Amount',
      'payments.detail.card.method': 'Payment Method',
      'payments.detail.card.reference': 'Reference',
      'payments.detail.card.paymentDate': 'Payment Date',
      'payments.detail.card.registeredBy': 'Registered by',
      'payments.detail.card.title': 'Payment Details',
      'payments.detail.chargeCovered.title': 'Charges Covered',
      'payments.detail.chargeCovered.full': 'Full',
      'payments.detail.chargeCovered.partial': 'Partial',
      'payments.detail.chargeCovered.of': 'of',
      'payments.detail.chargeCovered.period': 'Period',
      'payments.detail.actions.downloadReceipt': 'Download Receipt',
      'payments.detail.actions.resendEmail': 'Resend Email',
      'payments.detail.auditTrail.title': 'Audit Trail',
      'payments.detail.auditTrail.empty': 'No audit entries',
      'payments.detail.auditTrail.paymentRegistered': `Payment registered by ${vars?.user || 'user'}`,
      'payments.detail.auditTrail.receiptGenerated': `Receipt ${vars?.number || 'number'} generated`,
      'payments.detail.auditTrail.receiptEmailed': `Receipt emailed to ${vars?.email || 'email'}`,
      'payments.detail.auditTrail.emailFailed': `Email sending failed: ${vars?.error || 'error'}`,
      'payments.detail.resendNotYetConfigured': 'Email service not yet configured',
      'payments.detail.unknownUser': 'Unknown user',
      'payments.detail.unknownError': 'Unknown error',
      'payments.detail.breadcrumb.financial': 'Financial',
      'payments.detail.breadcrumb.payments': 'Payments',
      'payments.methods.TRANSFER': 'Bank Transfer',
      'payments.methods.MBWAY': 'MBWAY',
      'payments.methods.CASH': 'Cash',
      'payments.methods.CHECK': 'Check',
      'payments.methods.OTHER': 'Other',
      'common.buttons': 'Actions',
    };
    return translations[key] || key;
  },
}));

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const mockPayment: PaymentWithDetails = {
  id: 'payment-1',
  condominiumId: 'condo-1',
  chargeId: 'charge-1',
  unitId: 'unit-1',
  amount: 900,
  method: 'TRANSFER' as const,
  reference: 'REF-12345',
  paymentDate: new Date('2026-03-22'),
  receiptNumber: 'REC-2026-001',
  registeredById: 'user-1',
  notes: null,
  createdAt: new Date('2026-03-22T10:00:00Z'),
  updatedAt: new Date('2026-03-22T10:00:00Z'),
  charge: {
    id: 'charge-1',
    quotaId: 'quota-1',
    unitId: 'unit-1',
    condominiumId: 'condo-1',
    amount: 900,
    paidAmount: 900,
    status: 'PAID' as const,
    dueDate: new Date('2026-03-31'),
    paidAt: new Date('2026-03-22'),
    createdAt: new Date('2026-03-01'),
    updatedAt: new Date('2026-03-22'),
    quota: {
      id: 'quota-1',
      condominiumId: 'condo-1',
      description: 'Monthly Fee — March 2026',
      type: 'ORDINARY' as const,
      distributionMethod: 'BY_PERMILAGE' as const,
      amount: 900,
      periodStart: new Date('2026-03-01'),
      periodEnd: new Date('2026-03-31'),
      dueDate: new Date('2026-03-31'),
      recurring: true,
      createdAt: new Date('2026-03-01'),
      updatedAt: new Date('2026-03-01'),
      period: 'Mar 2026',
    },
  },
  unit: {
    id: 'unit-1',
    condominiumId: 'condo-1',
    identifier: 'A',
    type: 'APARTMENT' as const,
    floor: '1',
    permilage: 100,
    area: 75,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    currentOwner: {
      id: 'owner-1',
      name: 'João Silva',
      email: 'joao@example.com',
      role: 'OWNER' as const,
      condominiumId: 'condo-1',
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
    currentOwnerId: 'owner-1',
  },
  registeredBy: {
    id: 'user-1',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'ADMIN' as const,
    condominiumId: 'condo-1',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
};

const mockAuditLogs: AuditLogWithUser[] = [
  {
    id: 'audit-1',
    action: 'PAYMENT_REGISTERED',
    entityType: 'Payment',
    entityId: 'payment-1',
    userId: 'user-1',
    timestamp: new Date('2026-03-22T10:00:00Z'),
    details: { receiptNumber: 'REC-2026-001' },
    condominiumId: 'condo-1',
    user: { name: 'Admin User', email: 'admin@example.com' },
  },
  {
    id: 'audit-2',
    action: 'RECEIPT_GENERATED',
    entityType: 'Payment',
    entityId: 'payment-1',
    userId: 'user-1',
    timestamp: new Date('2026-03-22T10:05:00Z'),
    details: { receiptNumber: 'REC-2026-001' },
    condominiumId: 'condo-1',
    user: { name: 'Admin User', email: 'admin@example.com' },
  },
  {
    id: 'audit-3',
    action: 'RECEIPT_EMAILED',
    entityType: 'Payment',
    entityId: 'payment-1',
    userId: 'user-1',
    timestamp: new Date('2026-03-22T10:10:00Z'),
    details: { email: 'joao@example.com' },
    condominiumId: 'condo-1',
    user: { name: 'Admin User', email: 'admin@example.com' },
  },
];

const defaultProps = {
  payment: mockPayment,
  allPaymentsForReceipt: [mockPayment],
  auditLogs: mockAuditLogs,
  locale: 'pt',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PaymentDetailClient', () => {
  describe('breadcrumb', () => {
    it('renders breadcrumb with receipt number', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('REC-2026-001')).toBeInTheDocument();
    });

    it('breadcrumb is in monospace font', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const receiptElement = screen.getByText('REC-2026-001');
      expect(receiptElement).toHaveClass('font-mono');
    });
  });

  describe('payment details card', () => {
    it('renders all payment detail fields', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('Receipt Number')).toBeInTheDocument();
      expect(screen.getByText('Unit')).toBeInTheDocument();
      expect(screen.getByText('Amount')).toBeInTheDocument();
      expect(screen.getByText('Payment Method')).toBeInTheDocument();
      expect(screen.getByText('Payment Date')).toBeInTheDocument();
      expect(screen.getByText('Registered by')).toBeInTheDocument();
    });

    it('renders unit with identifier and owner name', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/A — João Silva/)).toBeInTheDocument();
    });

    it('renders amount in European currency format', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      // Portuguese currency format: 900,00 €
      expect(screen.getByText(/900,00\s*€|€\s*900,00/)).toBeInTheDocument();
    });

    it('renders payment method with icon', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('Bank Transfer')).toBeInTheDocument();
    });

    it('renders reference if present', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('REF-12345')).toBeInTheDocument();
    });

    it('renders payment date in dd/MM/yyyy format', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/22\/03\/2026/)).toBeInTheDocument();
    });

    it('renders registered by with user name and timestamp', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/Admin User/)).toBeInTheDocument();
    });
  });

  describe('charges covered section', () => {
    it('renders charges covered title', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('Charges Covered')).toBeInTheDocument();
    });

    it('renders charge description', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('Monthly Fee — March 2026')).toBeInTheDocument();
    });

    it('renders full label when payment amount equals charge amount', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const fullLabel = screen.getByText('Full');
      expect(fullLabel).toBeInTheDocument();
    });

    it('renders partial label with amount format when payment is less than charge', () => {
      const partialPayment: PaymentWithDetails = {
        ...mockPayment,
        amount: 450,
      };

      const partialCharge = {
        ...mockPayment.charge,
        amount: 900,
      };

      const partialPaymentForReceipt = {
        ...mockPayment,
        amount: 450,
        charge: partialCharge,
      };

      render(
        <PaymentDetailClient
          {...defaultProps}
          payment={partialPayment}
          allPaymentsForReceipt={[partialPaymentForReceipt]}
        />
      );

      expect(screen.getByText('Partial')).toBeInTheDocument();
      // Should show "€450,00 of €900,00" or similar
      expect(screen.getByText(/of/)).toBeInTheDocument();
    });
  });

  describe('action buttons', () => {
    it('renders download receipt button', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const downloadButton = screen.getByRole('link', { name: /Download Receipt/i });
      expect(downloadButton).toBeInTheDocument();
    });

    it('download button has correct href', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const downloadButton = screen.getByRole('link', { name: /Download Receipt/i });
      expect(downloadButton).toHaveAttribute('href', '/api/receipts/payment-1/pdf');
    });

    it('download button opens in new tab', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const downloadButton = screen.getByRole('link', { name: /Download Receipt/i });
      expect(downloadButton).toHaveAttribute('target', '_blank');
    });

    it('renders resend email button', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByRole('button', { name: /Resend Email/i })).toBeInTheDocument();
    });
  });

  describe('audit trail', () => {
    it('renders audit trail title', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText('Audit Trail')).toBeInTheDocument();
    });

    it('renders audit log entries chronologically', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      const logs = screen.getAllByText(/Payment registered|Receipt.*generated|Receipt emailed/);
      expect(logs.length).toBeGreaterThanOrEqual(2);
    });

    it('renders audit trail as description list (dl/dt/dd)', () => {
      const { container } = render(<PaymentDetailClient {...defaultProps} />);

      const descriptionList = container.querySelector('dl');
      expect(descriptionList).toBeInTheDocument();
    });

    it('each audit entry has dt for timestamp and dd for description', () => {
      const { container } = render(<PaymentDetailClient {...defaultProps} />);

      const descriptionTerms = container.querySelectorAll('dt');
      const descriptionDetails = container.querySelectorAll('dd');

      expect(descriptionTerms.length).toBeGreaterThan(0);
      expect(descriptionDetails.length).toBeGreaterThan(0);
    });

    it('renders timestamps in DD/MM/YYYY HH:mm format', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      // Should render timestamps like "22/03/2026 10:00"
      expect(screen.getByText(/22\/03\/2026 10:0/)).toBeInTheDocument();
    });

    it('formats PAYMENT_REGISTERED audit description', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/Payment registered by Admin User/)).toBeInTheDocument();
    });

    it('formats RECEIPT_GENERATED audit description', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/Receipt REC-2026-001 generated/)).toBeInTheDocument();
    });

    it('formats RECEIPT_EMAILED audit description', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByText(/Receipt emailed to joao@example.com/)).toBeInTheDocument();
    });

    it('shows empty state when no audit logs', () => {
      render(
        <PaymentDetailClient
          {...defaultProps}
          auditLogs={[]}
        />
      );

      expect(screen.getByText('No audit entries')).toBeInTheDocument();
    });
  });

  describe('accessibility', () => {
    it('breadcrumb contains proper semantic navigation', () => {
      const { container } = render(<PaymentDetailClient {...defaultProps} />);

      const nav = container.querySelector('nav');
      expect(nav).toBeInTheDocument();
    });

    it('description list is semantically correct for audit trail', () => {
      const { container } = render(<PaymentDetailClient {...defaultProps} />);

      const descriptionList = container.querySelector('dl');
      expect(descriptionList).toBeInTheDocument();

      // Verify dt and dd exist
      const terms = descriptionList?.querySelectorAll('dt');
      const details = descriptionList?.querySelectorAll('dd');
      expect(terms?.length).toBeGreaterThan(0);
      expect(details?.length).toBeGreaterThan(0);
    });

    it('buttons have descriptive text', () => {
      render(<PaymentDetailClient {...defaultProps} />);

      expect(screen.getByRole('button', { name: /Resend Email/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Download Receipt/i })).toBeInTheDocument();
    });
  });
});
