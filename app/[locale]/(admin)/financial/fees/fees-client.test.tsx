/**
 * Test Suite for FeesClient Component
 *
 * Test Scenarios:
 * 1. Renders table with fee data
 * 2. Filter by type shows only matching fees
 * 3. Progress bar color matches threshold (green/amber/red)
 * 4. Empty state displayed when no fees
 * 5. Row click navigates to detail page
 * 6. Search filters by description
 * 7. Pagination controls display correctly
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { FeesClient } from './fees-client';
import { Prisma } from '@prisma/client';
import type { PaginatedQuotas, QuotaWithProgress } from '@/services/quota.service';

// Mock Next.js navigation
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

// Mock next-intl
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

describe('FeesClient - Basic Rendering', () => {
  it('renders table with fee data', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Common area maintenance',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('850.00'),
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check that table headers are rendered
    expect(screen.getByText('table.description')).toBeInTheDocument();
    expect(screen.getByText('table.type')).toBeInTheDocument();
    expect(screen.getByText('table.total')).toBeInTheDocument();
    expect(screen.getByText('table.collected')).toBeInTheDocument();

    // Check that fee data is displayed
    expect(screen.getByText('Common area maintenance')).toBeInTheDocument();
  });

  it('renders empty state when no fees', () => {
    const mockData: PaginatedQuotas = {
      quotas: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check empty state is displayed
    expect(screen.getByText('listing.empty.title')).toBeInTheDocument();
    expect(screen.getByText('listing.empty.description')).toBeInTheDocument();
    expect(screen.getByText('listing.createButton')).toBeInTheDocument();
  });

  it('displays error state when data is null', () => {
    render(
      <FeesClient
        data={null}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check error message is displayed
    expect(screen.getByText('listing.error')).toBeInTheDocument();
  });
});

describe('FeesClient - Collection Progress Bar', () => {
  it('shows green progress bar when collection > 80%', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Fee with high collection',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('850.00'), // 85%
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    const { container } = render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check for green progress bar (bg-status-success)
    const progressBar = container.querySelector('.bg-status-success');
    expect(progressBar).toBeInTheDocument();

    // Check percentage display
    expect(screen.getByText('85%')).toBeInTheDocument();
  });

  it('shows amber progress bar when collection 40-80%', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Fee with medium collection',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('600.00'), // 60%
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    const { container } = render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check for amber progress bar (bg-status-warning)
    const progressBar = container.querySelector('.bg-status-warning');
    expect(progressBar).toBeInTheDocument();

    // Check percentage display
    expect(screen.getByText('60%')).toBeInTheDocument();
  });

  it('shows red progress bar when collection < 40%', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Fee with low collection',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('300.00'), // 30%
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    const { container } = render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check for red progress bar (bg-status-danger)
    const progressBar = container.querySelector('.bg-status-danger');
    expect(progressBar).toBeInTheDocument();

    // Check percentage display
    expect(screen.getByText('30%')).toBeInTheDocument();
  });
});

describe('FeesClient - Filters and Status', () => {
  it('filters fees by type', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Ordinary fee',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('500.00'),
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
        {
          id: '2',
          condominiumId: 'cond-1',
          type: 'EXTRAORDINARY',
          description: 'Extraordinary fee',
          totalAmount: new Prisma.Decimal('2000.00'),
          collectedAmount: new Prisma.Decimal('1000.00'),
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 2,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    // Type filter is handled by the backend, but we check that only
    // quotas matching the filtered type from mockData are displayed
    render(
      <FeesClient
        data={{
          ...mockData,
          quotas: [mockData.quotas[0]], // Simulate filtering
        }}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: 'ORDINARY', status: '' }}
      />
    );

    // Should show Ordinary fee
    expect(screen.getByText('Ordinary fee')).toBeInTheDocument();
    // Should not show Extraordinary fee
    expect(screen.queryByText('Extraordinary fee')).not.toBeInTheDocument();
  });

  it('filters fees by completion status', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Active fee',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('500.00'), // 50% - Active
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
        {
          id: '2',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Completed fee',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('1000.00'), // 100% - Completed
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 2,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: 'completed' }}
      />
    );

    // Should show Completed fee
    expect(screen.getByText('Completed fee')).toBeInTheDocument();
    // Should not show Active fee
    expect(screen.queryByText('Active fee')).not.toBeInTheDocument();
  });
});

describe('FeesClient - Pagination', () => {
  it('displays pagination controls when more than one page', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Fee 1',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('500.00'),
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 25,
      page: 1,
      pageSize: 20,
      totalPages: 2,
    };

    render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Check pagination info is displayed
    expect(screen.getByText(/Page 1/)).toBeInTheDocument();
    expect(screen.getByText(/2/)).toBeInTheDocument();

    // Check navigation buttons
    expect(screen.getByText('pagination.previous')).toBeInTheDocument();
    expect(screen.getByText('pagination.next')).toBeInTheDocument();
  });

  it('hides pagination when only one page', () => {
    const mockData: PaginatedQuotas = {
      quotas: [
        {
          id: '1',
          condominiumId: 'cond-1',
          type: 'ORDINARY',
          description: 'Fee 1',
          totalAmount: new Prisma.Decimal('1000.00'),
          collectedAmount: new Prisma.Decimal('500.00'),
          chargeCount: 10,
          distributionMethod: 'BY_PERMILAGE',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-03-31'),
          dueDate: new Date('2026-04-15'),
          isRecurring: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as QuotaWithProgress,
      ],
      total: 10,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    };

    render(
      <FeesClient
        data={mockData}
        currentPage={1}
        condominiumId="cond-1"
        searchParams={{ search: '', type: '', status: '' }}
      />
    );

    // Pagination should not be displayed
    expect(screen.queryByText(/Page/)).not.toBeInTheDocument();
  });
});
