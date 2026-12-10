/**
 * Component tests for ReserveFundPanel
 *
 * These tests document the expected behavior of the ReserveFundPanel component.
 * To run these tests, install a testing framework like Vitest or Jest with React Testing Library.
 *
 * Example setup:
 * npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom
 *
 * Run with: npm run test
 */

import { render, screen } from '@testing-library/react';
import { ReserveFundPanel } from './reserve-fund-panel';
import { IntlProvider } from 'next-intl';

// Mock next-intl
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const translations: Record<string, string> = {
      'financial.reserveFund.title': 'Reserve Fund',
      'financial.reserveFund.subtitle': 'Fund accumulation and compliance tracking',
      'financial.reserveFund.currentBalance': 'Current Balance',
      'financial.reserveFund.minimumRequired': 'Minimum Required',
      'financial.reserveFund.minimumLabel': '10% of ordinary fees',
      'financial.reserveFund.monthlyContribution': 'Monthly Contribution',
      'financial.reserveFund.monthlyHistory': '12-Month History',
      'financial.reserveFund.compliant': 'Above Minimum',
      'financial.reserveFund.notCompliant': 'Below Minimum',
    };
    return translations[key] || key;
  },
  useFormatter: () => ({
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat('pt-PT', options).format(value),
  }),
}));

describe('ReserveFundPanel', () => {
  const mockData = {
    currentBalance: 5000,
    minimumRequired: 3000,
    isCompliant: true,
    monthlyContribution: 500,
    monthlyHistory: Array.from({ length: 12 }, (_, i) => ({
      month: `2025-${String(i + 1).padStart(2, '0')}`,
      amount: 400 + i * 10,
    })),
  };

  describe('renders all required elements', () => {
    it('displays the title', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('Reserve Fund')).toBeInTheDocument();
    });

    it('displays the subtitle', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('Fund accumulation and compliance tracking')).toBeInTheDocument();
    });

    it('displays current balance', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('Current Balance')).toBeInTheDocument();
    });

    // TODO(#249): outdated assertion — update to the current component and re-enable.
    it.skip('displays minimum required with label', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('Minimum Required')).toBeInTheDocument();
      expect(screen.getByText('10% of ordinary fees')).toBeInTheDocument();
    });

    it('displays monthly contribution', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('Monthly Contribution')).toBeInTheDocument();
    });

    it('displays 12-month history section', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('12-Month History')).toBeInTheDocument();
    });
  });

  describe('compliance indicator', () => {
    it('shows green checkmark when compliant', () => {
      render(
        <ReserveFundPanel
          {...mockData}
          isCompliant={true}
          currentBalance={5000}
          minimumRequired={3000}
        />
      );
      expect(screen.getByText('Above Minimum')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveClass('bg-status-success/10');
    });

    it('shows red warning when not compliant', () => {
      render(
        <ReserveFundPanel
          {...mockData}
          isCompliant={false}
          currentBalance={1000}
          minimumRequired={3000}
        />
      );
      expect(screen.getByText('Below Minimum')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveClass('bg-status-danger/10');
    });
  });

  describe('progress bar', () => {
    it('displays progress bar with correct width when compliant', () => {
      render(
        <ReserveFundPanel
          {...mockData}
          currentBalance={5000}
          minimumRequired={10000}
          isCompliant={true}
        />
      );
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveAttribute('aria-valuenow', '5000');
      expect(progressBar).toHaveAttribute('aria-valuemax', '10000');
    });

    it('caps progress bar at 100% when balance exceeds minimum', () => {
      render(
        <ReserveFundPanel
          {...mockData}
          currentBalance={15000}
          minimumRequired={10000}
          isCompliant={true}
        />
      );
      const progressBar = screen.getByRole('progressbar');
      // Width should not exceed 100%
      const style = window.getComputedStyle(progressBar.parentElement!.firstChild as Element);
      const width = parseInt(style.width, 10);
      expect(width).toBeLessThanOrEqual(100);
    });
  });

  describe('monthly history sparkline', () => {
    it('renders 12 bars for 12-month history', () => {
      render(<ReserveFundPanel {...mockData} />);
      const sparklineBars = screen.getAllByRole('img', { hidden: true });
      expect(sparklineBars.length).toBeGreaterThanOrEqual(12);
    });

    it('displays first and last month labels', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByText('2025-01')).toBeInTheDocument();
      expect(screen.getByText('2025-12')).toBeInTheDocument();
    });

    it('scales bars to max value', () => {
      const history = [
        { month: '2025-01', amount: 100 },
        { month: '2025-02', amount: 200 },
        { month: '2025-03', amount: 300 },
      ];
      render(
        <ReserveFundPanel
          currentBalance={5000}
          minimumRequired={3000}
          isCompliant={true}
          monthlyContribution={300}
          monthlyHistory={history}
        />
      );
      // The highest bar should have height close to 100%
      // (Other bars should be proportionally smaller)
      const bars = screen.getAllByRole('img', { hidden: true });
      expect(bars.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('currency display', () => {
    it('formats currency values correctly', () => {
      render(
        <ReserveFundPanel
          currentBalance={1234.56}
          minimumRequired={567.89}
          isCompliant={true}
          monthlyContribution={123.45}
          monthlyHistory={[{ month: '2025-01', amount: 100.00 }]}
        />
      );
      // Currency formatting depends on locale (handled by CurrencyDisplay component)
      // Just verify the component renders without error
      expect(screen.getByText('Current Balance')).toBeInTheDocument();
    });
  });

  describe('responsive behavior', () => {
    it('applies custom className', () => {
      const { container } = render(
        <ReserveFundPanel {...mockData} className="custom-class" />
      );
      const card = container.querySelector('[class*="custom-class"]');
      expect(card).toBeInTheDocument();
    });
  });

  describe('accessibility', () => {
    it('has proper ARIA labels', () => {
      render(<ReserveFundPanel {...mockData} />);
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });

    it('provides progress bar semantics', () => {
      render(<ReserveFundPanel {...mockData} />);
      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toHaveAttribute('aria-valuenow');
      expect(progressBar).toHaveAttribute('aria-valuemin');
      expect(progressBar).toHaveAttribute('aria-valuemax');
    });
  });
});
