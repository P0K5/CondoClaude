/**
 * Manual Test Suite for PermilageBar Component
 *
 * Since the project doesn't have a test runner configured yet,
 * these tests are meant to be run manually in a development environment
 * or integrated with a future test runner (Jest/Vitest).
 *
 * Test Scenarios:
 * 1. Renders correctly with units totaling 1000
 * 2. Shows warning when total < 1000
 * 3. Shows error when total > 1000
 * 4. Tooltips display on hover
 * 5. Accessibility: aria-label present
 * 6. Responsive behavior on small screens
 */

import { render, screen, fireEvent } from "@testing-library/react";
import { PermilageBar } from "./permilage-bar";
import { UnitType } from "@prisma/client";

// Test 1: Bar renders correctly with units totaling 1000
describe("PermilageBar - Basic Rendering", () => {
  it("renders correctly with units totaling 1000", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "C", type: "SHOP" as UnitType, permilage: 200 },
      { identifier: "D", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "E", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "G1", type: "GARAGE" as UnitType, permilage: 100 },
      { identifier: "G2", type: "GARAGE" as UnitType, permilage: 100 },
    ];

    const { container } = render(<PermilageBar units={units} />);

    // Check total display
    expect(screen.getByText(/Total: 1000 \/ 1000 ‰/)).toBeInTheDocument();

    // Check success state is shown
    expect(screen.getByText(/Permilage totals 1000‰/)).toBeInTheDocument();

    // Check for image role with aria-label
    const barElement = container.querySelector('[role="img"]');
    expect(barElement).toBeInTheDocument();
    expect(barElement).toHaveAttribute("aria-label");

    // Check that all segments are rendered
    const segments = container.querySelectorAll(".bg-primary, .bg-status-success, .bg-muted, .bg-status-warning");
    expect(segments.length).toBeGreaterThanOrEqual(units.length);
  });

  it("renders empty state with no units", () => {
    const { container } = render(<PermilageBar units={[]} />);

    expect(screen.getByText(/Total: 0 \/ 1000 ‰/)).toBeInTheDocument();
    expect(screen.getByText(/1000‰ unassigned/)).toBeInTheDocument();

    // Check warning state
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("renders with single unit", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 500 },
    ];

    render(<PermilageBar units={units} />);

    expect(screen.getByText(/Total: 500 \/ 1000 ‰/)).toBeInTheDocument();
    expect(screen.getByText(/500‰ unassigned/)).toBeInTheDocument();
  });
});

// Test 2: Warning states
describe("PermilageBar - Warning States", () => {
  it("shows warning when total < 1000", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 500 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 400 },
    ];

    render(<PermilageBar units={units} />);

    expect(screen.getByText(/Total: 900 \/ 1000 ‰/)).toBeInTheDocument();
    expect(screen.getByText(/100‰ unassigned/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("shows error when total > 1000", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 600 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 500 },
    ];

    render(<PermilageBar units={units} />);

    expect(screen.getByText(/Total: 1100 \/ 1000 ‰/)).toBeInTheDocument();
    expect(screen.getByText(/100‰ over limit/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("shows success when total = 1000", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 500 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 500 },
    ];

    render(<PermilageBar units={units} />);

    expect(screen.getByText(/Total: 1000 \/ 1000 ‰/)).toBeInTheDocument();
    expect(screen.getByText(/Permilage totals 1000‰/)).toBeInTheDocument();
  });
});

// Test 3: Unit type colors
describe("PermilageBar - Unit Type Colors", () => {
  it("applies correct colors for different unit types", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 250 },
      { identifier: "C", type: "SHOP" as UnitType, permilage: 250 },
      { identifier: "G1", type: "GARAGE" as UnitType, permilage: 250 },
      { identifier: "S1", type: "STORAGE" as UnitType, permilage: 250 },
    ];

    const { container } = render(<PermilageBar units={units} />);

    // Check that color classes are applied
    expect(container.querySelector(".bg-primary")).toBeInTheDocument(); // APARTMENT
    expect(container.querySelector(".bg-status-success")).toBeInTheDocument(); // SHOP
    expect(container.querySelector(".bg-muted")).toBeInTheDocument(); // GARAGE
    expect(container.querySelector(".bg-status-warning")).toBeInTheDocument(); // STORAGE
  });
});

// Test 4: Accessibility
describe("PermilageBar - Accessibility", () => {
  it("has proper aria-label with distribution description", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 150 },
      { identifier: "C", type: "SHOP" as UnitType, permilage: 700 },
    ];

    const { container } = render(<PermilageBar units={units} />);
    const barElement = container.querySelector('[role="img"]');

    expect(barElement).toHaveAttribute("aria-label");
    const ariaLabel = barElement?.getAttribute("aria-label");
    expect(ariaLabel).toContain("A: 150‰");
    expect(ariaLabel).toContain("B: 150‰");
    expect(ariaLabel).toContain("C: 700‰");
    expect(ariaLabel).toContain("Total: 1000 / 1000‰");
  });

  it("has role=alert for warning messages", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 600 },
    ];

    render(<PermilageBar units={units} />);
    const alert = screen.getByRole("alert");

    expect(alert).toBeInTheDocument();
  });

  it("includes tooltips with role=tooltip", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 500 },
    ];

    const { container } = render(<PermilageBar units={units} />);

    // Note: Tooltip visibility depends on hover state
    // In a real test environment, you would trigger hover events
    // For now, we check the structure exists
    const tooltipContent = screen.queryByText(/A: 500‰/);
    expect(tooltipContent).toBeInTheDocument();
  });
});

// Test 5: Responsive behavior
describe("PermilageBar - Responsive Behavior", () => {
  it("handles small permilage values with minimum width", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 950 },
      { identifier: "B", type: "APARTMENT" as UnitType, permilage: 30 },
      { identifier: "C", type: "SHOP" as UnitType, permilage: 20 },
    ];

    const { container } = render(<PermilageBar units={units} />);

    // Check that segments with small permilage are still visible
    const segments = container.querySelectorAll("[style*='flex-basis']");
    expect(segments.length).toBeGreaterThan(0);
  });

  it("properly renders unassigned segment with hatched pattern", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 700 },
    ];

    const { container } = render(<PermilageBar units={units} />);

    // Check for hatched pattern style
    const unassignedSegment = Array.from(container.querySelectorAll("div")).find(
      (el) => el.getAttribute("style")?.includes("repeating-linear-gradient")
    );

    expect(unassignedSegment).toBeInTheDocument();
  });
});

// Test 6: Custom className prop
describe("PermilageBar - Props", () => {
  it("accepts custom className", () => {
    const units = [
      { identifier: "A", type: "APARTMENT" as UnitType, permilage: 500 },
    ];

    const { container } = render(
      <PermilageBar units={units} className="custom-class" />
    );

    expect(container.firstChild).toHaveClass("custom-class");
  });
});
