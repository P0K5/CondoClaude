/**
 * Component tests for EmailPreviewClient (#65).
 *
 * Mocks `../template-registry` with simple fake components instead of the
 * real email templates — those are already covered by their own tests
 * (emails/__tests__/*.test.tsx); this file only exercises the preview
 * page's own switching logic: template selection, locale toggle, width
 * toggle, and the MidYearRevision variant selector.
 *
 * Run with:
 * npx jest --runInBand --testMatch "**\/email-preview-client.test.tsx"
 */

import { render, screen, fireEvent } from "@testing-library/react";
import { EmailPreviewClient } from "../email-preview-client";

jest.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => {
    const dict: Record<string, string> = {
      templateLabel: "Select a template",
      variantLabel: "Variant:",
      variantMoreOwed: "More Owed",
      variantCredit: "Credit",
      previewSizeLabel: "Preview size:",
      previewSizeMobile: "Mobile",
      previewSizeDesktop: "Desktop",
      welcomeAlwaysBilingualNote: "Always bilingual — toggle has no effect.",
    };
    return (key: string) => dict[key] ?? `${namespace}.${key}`;
  },
}));

// Radix Select can't be driven in jsdom (pointer capture / portals) — same
// native-<select> swap already used by reports-client.test.tsx.
jest.mock("@/components/ui/select", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const SelectTrigger = () => null;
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
  }) => (
    <select
      aria-label="template-select"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
    >
      {children}
    </select>
  );
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
});

jest.mock("../template-registry", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const TEMPLATE_LIST = [
    "PaymentReceipt",
    "PaymentReminder",
    "Announcement",
    "TicketNew",
    "TicketUpdate",
    "Welcome",
    "MonthlySummary",
    "AnnualBudgetActivation",
    "MidYearRevision",
    "PenaltyApplied",
    "CreditApplied",
  ];
  const makeComponent = (name: string) =>
    function FakeTemplate(props: { locale?: string; variant?: string }) {
      return React.createElement(
        "div",
        {
          "data-testid": "preview",
          "data-template": name,
          "data-locale": props.locale ?? "(none)",
          "data-variant": props.variant ?? "(none)",
        },
        name,
      );
    };
  const TEMPLATE_REGISTRY = Object.fromEntries(
    TEMPLATE_LIST.map((name) => [
      name,
      {
        component: makeComponent(name),
        label: { pt: `${name} (PT)`, en: `${name} (EN)` },
        previewProps: {},
      },
    ]),
  );
  return { TEMPLATE_REGISTRY, TEMPLATE_LIST };
});

describe("EmailPreviewClient", () => {
  it("defaults to PaymentReceipt in PT, desktop width", () => {
    const { container } = render(<EmailPreviewClient />);
    const preview = screen.getByTestId("preview");
    expect(preview).toHaveAttribute("data-template", "PaymentReceipt");
    expect(preview).toHaveAttribute("data-locale", "pt");
    expect(container.querySelector('[style*="600px"]')).not.toBeNull();
    // A real translated label, not just a data-* attribute — catches a
    // broken/renamed t() key, which the mock's `?? namespace.key` fallback
    // would otherwise silently paper over.
    expect(screen.getByText("Select a template")).toBeInTheDocument();
  });

  it("switches the rendered template when a different one is selected", () => {
    render(<EmailPreviewClient />);
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "TicketNew" },
    });
    expect(screen.getByTestId("preview")).toHaveAttribute(
      "data-template",
      "TicketNew",
    );
  });

  it("re-renders the preview in English when EN is toggled", () => {
    render(<EmailPreviewClient />);
    fireEvent.click(screen.getByText("EN"));
    expect(screen.getByTestId("preview")).toHaveAttribute("data-locale", "en");
  });

  it("shows the variant selector only for MidYearRevision, and switches variants", () => {
    render(<EmailPreviewClient />);
    expect(screen.queryByText("More Owed")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "MidYearRevision" },
    });
    expect(screen.getByTestId("preview")).toHaveAttribute(
      "data-variant",
      "MORE_OWED",
    );

    fireEvent.click(screen.getByText("Credit"));
    expect(screen.getByTestId("preview")).toHaveAttribute(
      "data-variant",
      "CREDIT",
    );
  });

  it("resets the variant to MORE_OWED when switching away from and back to MidYearRevision", () => {
    render(<EmailPreviewClient />);
    const select = screen.getByRole("combobox");

    fireEvent.change(select, { target: { value: "MidYearRevision" } });
    fireEvent.click(screen.getByText("Credit"));
    expect(screen.getByTestId("preview")).toHaveAttribute(
      "data-variant",
      "CREDIT",
    );

    fireEvent.change(select, { target: { value: "PaymentReceipt" } });
    fireEvent.change(select, { target: { value: "MidYearRevision" } });
    expect(screen.getByTestId("preview")).toHaveAttribute(
      "data-variant",
      "MORE_OWED",
    );
  });

  it("shows the bilingual note only when Welcome is selected", () => {
    render(<EmailPreviewClient />);
    expect(screen.queryByText(/Always bilingual/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Welcome" },
    });
    expect(screen.getByText(/Always bilingual/)).toBeInTheDocument();
  });

  it("toggles the preview width between mobile and desktop", () => {
    // Starts at the default (desktop/600px) — switch to mobile first and
    // assert the 600px box is actually GONE, not just that 375px appeared
    // alongside it, so this can't pass on a toggle that's wired to do
    // nothing (the initial render already contains 600px).
    const { container } = render(<EmailPreviewClient />);
    expect(container.querySelector('[style*="600px"]')).not.toBeNull();

    fireEvent.click(screen.getByText("Mobile"));
    expect(container.querySelector('[style*="375px"]')).not.toBeNull();
    expect(container.querySelector('[style*="600px"]')).toBeNull();

    fireEvent.click(screen.getByText("Desktop"));
    expect(container.querySelector('[style*="600px"]')).not.toBeNull();
    expect(container.querySelector('[style*="375px"]')).toBeNull();
  });
});
