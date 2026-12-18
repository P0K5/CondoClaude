/**
 * Component tests for FeesClient
 *
 * Covers:
 * - #296: Status filter aliases for "overdue" and "outstanding"
 *   - When status param is "overdue" or "outstanding", they should be treated
 *     as aliases for "active" (not fully collected)
 *   - The Select should display "active" for these aliased values
 */

import { render, screen } from "@testing-library/react";
import { FeesClient } from "../fees-client";
import type {
  SerializedPaginatedQuotas,
  SerializedQuotaWithProgress,
} from "@/services/quota.service";
import {
  QuotaType,
  DistributionMethod,
  QuotaStatus,
} from "@prisma/client";

// Mock the navigation hook
jest.mock("@/src/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    refresh: jest.fn(),
  }),
}));

// Mock next-intl
jest.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => {
    const dict: Record<string, Record<string, string>> = {
      fees: {
        "filters.kindFilter": "Kind",
        "filters.allKinds": "All kinds",
        "filters.statusFilter": "Status",
        "filters.allStatuses": "All statuses",
        "filters.statusOptions.active": "Active",
        "filters.statusOptions.completed": "Completed",
        "filters.searchPlaceholder": "Search...",
        "kind.BUDGET": "Budget",
        "kind.RESERVE_FUND": "Reserve Fund",
        "kind.EXTRAORDINARY": "Extraordinary",
        "kind.PENALTY": "Penalty",
        "kind.ADJUSTMENT": "Adjustment",
        "listing.error": "Error loading fees",
        "listing.empty.title": "No fees",
        "listing.empty.description": "Create a new fee to get started",
        "listing.createButton": "Create fee",
        "listing.noResults.title": "No results",
        "listing.noResults.description": "Try adjusting your filters",
        "table.description": "Description",
        "table.kind": "Kind",
        "table.total": "Total",
        "table.collected": "Collected",
        "table.status": "Status",
        "table.dueDate": "Due Date",
        "table.actions": "Actions",
        "actions.view": "View",
        "actions.edit": "Edit",
        "actions.delete": "Delete",
      },
      common: {
        "pagination.page": "Page",
        "pagination.of": "of",
        "pagination.previous": "Previous",
        "pagination.next": "Next",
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

// Mock next/navigation
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

describe("FeesClient - Status filter aliases", () => {
  const createMockData = (): SerializedPaginatedQuotas => ({
    quotas: [
      {
        id: "quota-1",
        description: "2024 Budget",
        type: QuotaType.ORDINARY,
        periodStart: new Date("2024-01-01"),
        periodEnd: new Date("2024-12-31"),
        dueDate: new Date("2024-02-01"),
        totalAmount: 1000,
        collectedAmount: 500,
        createdAt: new Date(),
        updatedAt: new Date(),
        condominiumId: "condo-1",
        distributionMethod: DistributionMethod.BY_PERMILAGE,
        status: QuotaStatus.ACTIVE,
        budgetId: null,
        parentQuotaId: null,
        penaltyEnabled: false,
        chargeCount: 10,
      },
      {
        id: "quota-2",
        description: "2024 Reserve Fund",
        type: QuotaType.RESERVE_FUND,
        periodStart: new Date("2024-01-01"),
        periodEnd: new Date("2024-12-31"),
        dueDate: new Date("2024-02-01"),
        totalAmount: 500,
        collectedAmount: 500,
        createdAt: new Date(),
        updatedAt: new Date(),
        condominiumId: "condo-1",
        distributionMethod: DistributionMethod.BY_PERMILAGE,
        status: QuotaStatus.ACTIVE,
        budgetId: null,
        parentQuotaId: null,
        penaltyEnabled: false,
        chargeCount: 5,
      },
    ],
    total: 2,
    page: 1,
    pageSize: 10,
    totalPages: 1,
  });

  it("renders without crashing with empty search params", () => {
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "",
          kind: "",
          year: "",
        }}
      />,
    );
    expect(screen.getByText("2024 Budget")).toBeInTheDocument();
  });

  it("filters to incomplete quotas when status is 'active'", () => {
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "active",
          kind: "",
          year: "",
        }}
      />,
    );
    // Should show the incomplete quota (quota-1 with 50% collection)
    expect(screen.getByText("2024 Budget")).toBeInTheDocument();
    // Should NOT show the completed quota (quota-2 with 100% collection)
    expect(screen.queryByText("2024 Reserve Fund")).not.toBeInTheDocument();
  });

  it("filters to incomplete quotas when status is 'overdue' (alias for active)", () => {
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "overdue",
          kind: "",
          year: "",
        }}
      />,
    );
    // Should show the incomplete quota (quota-1 with 50% collection)
    expect(screen.getByText("2024 Budget")).toBeInTheDocument();
    // Should NOT show the completed quota (quota-2 with 100% collection)
    expect(screen.queryByText("2024 Reserve Fund")).not.toBeInTheDocument();
  });

  it("filters to incomplete quotas when status is 'outstanding' (alias for active)", () => {
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "outstanding",
          kind: "",
          year: "",
        }}
      />,
    );
    // Should show the incomplete quota (quota-1 with 50% collection)
    expect(screen.getByText("2024 Budget")).toBeInTheDocument();
    // Should NOT show the completed quota (quota-2 with 100% collection)
    expect(screen.queryByText("2024 Reserve Fund")).not.toBeInTheDocument();
  });

  it("displays 'Active' in the Select when status query param is 'overdue' (aliased)", () => {
    // Verifies acceptance criterion 3: the Select shows the aliased value correctly
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "overdue",
          kind: "",
          year: "",
        }}
      />,
    );
    // Find the status filter Select trigger by aria-label (Radix UI uses combobox role)
    const statusSelect = screen.getByRole("combobox", {
      name: /filter by status/i,
    });
    // Verify the Select displays "Active" (the mapped label for the "overdue" alias)
    expect(statusSelect).toHaveTextContent("Active");
  });

  it("displays 'Active' in the Select when status query param is 'outstanding' (aliased)", () => {
    // Verifies acceptance criterion 3: the Select shows the aliased value correctly
    const data = createMockData();
    render(
      <FeesClient
        data={data}
        currentPage={1}
        condominiumId="condo-1"
        searchParams={{
          search: "",
          type: "",
          status: "outstanding",
          kind: "",
          year: "",
        }}
      />,
    );
    // Find the status filter Select trigger by aria-label (Radix UI uses combobox role)
    const statusSelect = screen.getByRole("combobox", {
      name: /filter by status/i,
    });
    // Verify the Select displays "Active" (the mapped label for the "outstanding" alias)
    expect(statusSelect).toHaveTextContent("Active");
  });
});
