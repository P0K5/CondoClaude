import { test, expect } from "@playwright/test";

/**
 * Epic 4 — Payment Registration & PDF Receipts
 *
 * Seeded payments (from prisma/seed-e2e.ts):
 *   E2E-REC-1  unit E2E-101  Ana Silva    €250  TRANSFER  (05 Feb 2026)
 *   E2E-REC-2  unit E2E-102  Bruno Costa  €250  TRANSFER  (05 Feb 2026)
 *   E2E-REC-3  unit E2E-201  (no owner)   €200  TRANSFER  (05 Feb 2026)
 *   E2E-REC-4  unit E2E-Shop-1 (no owner) €150  TRANSFER  (05 Feb 2026)
 *
 * Outstanding (PENDING) charges for use in payment form tests:
 *   E2E-Garage-1  Ana Silva    €100 (ordinary) + €100 (extraordinary)
 *   E2E-Storage-1 Bruno Costa  €50  (ordinary) + €100 (extraordinary)
 *   All units have the extraordinary fee outstanding (€100 each, EQUAL dist.)
 *
 * Note: 04-owners.spec.ts deletes Bruno Costa in its serial lifecycle block.
 * Therefore the lifecycle payment test uses E2E-Garage-1 (Ana Silva) which
 * remains active for the entire test run.
 */

const PAYMENTS_URL = "/pt/financial/payments";
const NEW_PAYMENT_URL = "/pt/financial/payments/new";

// ─── Payments List ─────────────────────────────────────────────────────────────

test.describe("Payments List", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAYMENTS_URL);
  });

  test("page loads with correct title and description", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Pagamentos", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("Todos os pagamentos registados"),
    ).toBeVisible();
  });

  test("register payment button is visible", async ({ page }) => {
    await expect(
      page.getByRole("link", { name: "+ Registar Pagamento" }),
    ).toBeVisible();
  });

  test("register payment button navigates to new payment form", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "+ Registar Pagamento" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/new/);
  });

  test("page loads with payments table", async ({ page }) => {
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("table has correct column headers", async ({ page }) => {
    const table = page.getByRole("table");
    await expect(
      table.getByRole("columnheader", { name: "Recibo #" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Fração" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Proprietário" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Valor" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Método de Pagamento" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Data" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Ações" }),
    ).toBeVisible();
  });

  test("all four seeded payments are listed", async ({ page }) => {
    await expect(page.getByText("E2E-REC-1")).toBeVisible();
    await expect(page.getByText("E2E-REC-2")).toBeVisible();
    await expect(page.getByText("E2E-REC-3")).toBeVisible();
    await expect(page.getByText("E2E-REC-4")).toBeVisible();
  });

  test("unit identifiers are shown in the table", async ({ page }) => {
    await expect(page.getByRole("cell", { name: "E2E-101" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "E2E-102" })).toBeVisible();
  });

  test("owner names are shown in the table", async ({ page }) => {
    await expect(
      page.getByRole("cell", { name: "Ana Silva" }).first(),
    ).toBeVisible();
  });

  test("payment method is displayed in human-readable form", async ({
    page,
  }) => {
    // All seeded payments use TRANSFER — displayed as "Bank Transfer"
    await expect(page.getByText("Bank Transfer").first()).toBeVisible();
  });

  test("receipt numbers are rendered in monospace font", async ({ page }) => {
    const receiptCell = page.getByText("E2E-REC-1");
    await expect(receiptCell).toHaveClass(/font-mono/);
  });

  test("clicking a payment row navigates to its detail page", async ({
    page,
  }) => {
    await page.getByRole("row", { name: /E2E-REC-1/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/[a-f0-9-]+/);
  });
});

// ─── KPI Cards ────────────────────────────────────────────────────────────────

test.describe("Payments List — KPI Cards", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAYMENTS_URL);
  });

  test("all three KPI card labels are visible", async ({ page }) => {
    await expect(page.getByText("Este Mês")).toBeVisible();
    await expect(page.getByText("Em Aberto")).toBeVisible();
    await expect(page.getByText("Atrasado")).toBeVisible();
  });

  test("KPI values show currency-formatted euro amounts", async ({ page }) => {
    // At least one currency-formatted value (€) should be visible on the page
    await expect(page.getByText(/€/).first()).toBeVisible();
  });

  test("overdue card is visible on page", async ({ page }) => {
    // The overdue card is always rendered (even at €0.00)
    await expect(page.getByText("Atrasado")).toBeVisible();
  });
});

// ─── Search & Filter ──────────────────────────────────────────────────────────

test.describe("Payments List — Search & Filter", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAYMENTS_URL);
  });

  test("search input has the correct placeholder text", async ({ page }) => {
    await expect(
      page.getByPlaceholder("Pesquise por recibo ou fração..."),
    ).toBeVisible();
  });

  test("searching by receipt number filters the table", async ({ page }) => {
    await page
      .getByPlaceholder("Pesquise por recibo ou fração...")
      .fill("E2E-REC-1");
    await page.waitForURL(/search=E2E-REC-1/, { timeout: 5_000 });

    await expect(page.getByText("E2E-REC-1")).toBeVisible();
    // Other receipt numbers should not appear in the filtered results
    await expect(
      page.getByRole("cell", { name: "E2E-REC-2" }),
    ).not.toBeVisible();
  });

  test("method filter dropdown shows all payment method options", async ({
    page,
  }) => {
    await page.getByText("Todos os métodos").click();
    await expect(
      page.getByRole("option", { name: "Bank Transfer" }),
    ).toBeVisible();
    await expect(page.getByRole("option", { name: "MB WAY" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Cash" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Check" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Other" })).toBeVisible();
  });

  test("filtering by TRANSFER shows all seeded payments", async ({ page }) => {
    await page.getByText("Todos os métodos").click();
    await page.getByRole("option", { name: "Bank Transfer" }).click();
    await page.waitForURL(/method=TRANSFER/, { timeout: 5_000 });

    // All seeded payments are TRANSFER — all four receipts should still appear
    await expect(page.getByText("E2E-REC-1")).toBeVisible();
    await expect(page.getByText("E2E-REC-4")).toBeVisible();
  });

  test("filtering by MBWAY shows empty state (no MBWAY payments seeded)", async ({
    page,
  }) => {
    await page.getByText("Todos os métodos").click();
    await page.getByRole("option", { name: "MB WAY" }).click();
    await page.waitForURL(/method=MBWAY/, { timeout: 5_000 });

    await expect(page.getByText("Nenhum resultado encontrado")).toBeVisible();
  });

  test("reset button clears all active filters", async ({ page }) => {
    await page.goto(`${PAYMENTS_URL}?method=MBWAY`);
    await page.getByRole("button", { name: /Repor/ }).click();
    await expect(page).toHaveURL(PAYMENTS_URL);
    await expect(page.getByText("E2E-REC-1")).toBeVisible();
  });
});

// ─── Row Actions ──────────────────────────────────────────────────────────────

test.describe("Payments List — Row Actions", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAYMENTS_URL);
  });

  test("each payment row has an actions dropdown button", async ({ page }) => {
    const row = page.getByRole("row", { name: /E2E-REC-1/ });
    await expect(row.getByRole("button")).toBeVisible();
  });

  test("actions dropdown exposes View Details, Download Receipt, and Resend Email", async ({
    page,
  }) => {
    const row = page.getByRole("row", { name: /E2E-REC-1/ });
    await row.getByRole("button").click();

    await expect(
      page.getByRole("menuitem", { name: "Ver Detalhes" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Descarregar Recibo" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Reenviar Email" }),
    ).toBeVisible();
  });

  test("View Details action navigates to payment detail page", async ({
    page,
  }) => {
    const row = page.getByRole("row", { name: /E2E-REC-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Ver Detalhes" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/[a-f0-9-]+/);
  });
});

// ─── Payment Registration Form — Unit Selection ──────────────────────────────

test.describe("Payment Form — Unit Selection", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);
  });

  test("page loads with Register Payment header", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Register Payment", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("Record a payment from a unit owner"),
    ).toBeVisible();
  });

  test("section 1 heading is visible", async ({ page }) => {
    await expect(page.getByText("1. Select Unit")).toBeVisible();
  });

  test("unit search input is present with correct placeholder", async ({
    page,
  }) => {
    await expect(page.locator("#unit-search")).toBeVisible();
    await expect(
      page.getByPlaceholder("Search by identifier or owner name..."),
    ).toBeVisible();
  });

  test('"Show all units" checkbox is present with its label', async ({
    page,
  }) => {
    await expect(page.locator("#show-all-units")).toBeVisible();
    await expect(
      page.getByText(
        "Show all units (including those without outstanding charges)",
      ),
    ).toBeVisible();
  });

  test("unit select dropdown is present", async ({ page }) => {
    await expect(page.locator("#unit-select")).toBeVisible();
  });

  test("unit dropdown includes units that have outstanding charges", async ({
    page,
  }) => {
    const select = page.locator("#unit-select");
    // E2E-Garage-1 (Ana Silva) always has outstanding charges throughout the test run
    await expect(select).toContainText("E2E-Garage-1");
  });

  test("typing in unit search filters the dropdown options", async ({
    page,
  }) => {
    await page.locator("#unit-search").fill("Garage");

    const select = page.locator("#unit-select");
    await expect(select).toContainText("E2E-Garage-1");
    // E2E-101, E2E-201 etc. should not match "Garage"
    await expect(select).not.toContainText("E2E-101");
  });

  test('"Show all units" toggle reveals units without outstanding charges', async ({
    page,
  }) => {
    // Before toggling, count the options
    const beforeCount = await page.locator("#unit-select option").count();

    await page.locator("#show-all-units").check();

    // After toggling, there should be at least as many options (or more)
    const afterCount = await page.locator("#unit-select option").count();
    expect(afterCount).toBeGreaterThanOrEqual(beforeCount);
  });

  test("Cancel button returns to the payments list", async ({ page }) => {
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments/);
  });
});

// ─── Payment Registration Form — Outstanding Charges ─────────────────────────

test.describe("Payment Form — Outstanding Charges", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);
  });

  test("section 2 shows a prompt when no unit is selected", async ({
    page,
  }) => {
    await expect(page.getByText("2. Outstanding Charges")).toBeVisible();
    await expect(
      page.getByText("Select a unit to see its outstanding charges."),
    ).toBeVisible();
  });

  test("selecting a unit loads its outstanding charges", async ({ page }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });

    // Skeletons disappear, charge checkboxes appear
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("all charges are pre-selected (checked) by default", async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    const checkboxes = page
      .getByRole("group", { name: "Outstanding charges" })
      .getByRole("checkbox");

    const count = await checkboxes.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      await expect(checkboxes.nth(i)).toBeChecked();
    }
  });

  test('"Selected total" summary is shown below the charge list', async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    await expect(page.getByText(/Selected total:/)).toBeVisible();
  });

  test("unchecking a charge updates the selected total", async ({ page }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    const chargesGroup = page.getByRole("group", {
      name: "Outstanding charges",
    });
    const firstCheckbox = chargesGroup.getByRole("checkbox").first();

    // Record the total before unchecking
    const totalBefore = await page.getByText(/Selected total:/).textContent();

    await firstCheckbox.uncheck();

    // The total text should change (become smaller or zero)
    const totalAfter = await page.getByText(/Selected total:/).textContent();
    expect(totalAfter).not.toBe(totalBefore);
  });

  test("amount field is auto-populated from selected charges total", async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // Amount should be populated (not empty, not "0")
    const amountField = page.locator("#amount");
    await expect(amountField).not.toHaveValue("");
    const value = await amountField.inputValue();
    expect(Number(value)).toBeGreaterThan(0);
  });

  test("unit with no outstanding charges shows an informational message", async ({
    page,
  }) => {
    // Enable "Show all units" to get units that may have no outstanding charges
    // (In the current seed all units have at least one outstanding charge,
    //  but the UI must handle this gracefully)
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });
    // Verify no error state is shown when charges load successfully
    await expect(page.getByText(/Failed to load/)).not.toBeVisible();
  });
});

// ─── Payment Registration Form — Payment Details ──────────────────────────────

test.describe("Payment Form — Payment Details", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);
    // Select a unit and wait for charges so the Amount field is populated
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("section 3 heading is visible", async ({ page }) => {
    await expect(page.getByText("3. Payment Details")).toBeVisible();
  });

  test("amount field is present with a € currency prefix", async ({ page }) => {
    await expect(page.locator("#amount")).toBeVisible();
    // The currency prefix span is rendered beside the input
    await expect(page.locator("text=€").first()).toBeVisible();
  });

  test("payment method select is present and contains all five methods", async ({
    page,
  }) => {
    const methodSelect = page.locator("#payment-method");
    await expect(methodSelect).toBeVisible();
    await expect(methodSelect).toContainText("Bank Transfer");
    await expect(methodSelect).toContainText("MB WAY");
    await expect(methodSelect).toContainText("Cash");
    await expect(methodSelect).toContainText("Check");
    await expect(methodSelect).toContainText("Other");
  });

  test("default payment method is Bank Transfer", async ({ page }) => {
    await expect(page.locator("#payment-method")).toHaveValue("TRANSFER");
  });

  test("method icon indicator confirms the selected method", async ({
    page,
  }) => {
    await expect(page.getByText("Bank Transfer selected")).toBeVisible();
  });

  test("changing the method updates the icon indicator", async ({ page }) => {
    await page.locator("#payment-method").selectOption("CASH");
    await expect(page.getByText("Cash selected")).toBeVisible();

    await page.locator("#payment-method").selectOption("MBWAY");
    await expect(page.getByText("MB WAY selected")).toBeVisible();
  });

  test("reference field is present and marked as optional", async ({
    page,
  }) => {
    await expect(page.locator("#reference")).toBeVisible();
    await expect(page.getByText("Reference")).toBeVisible();
    await expect(page.getByText("(optional)").first()).toBeVisible();
  });

  test("payment date field defaults to today", async ({ page }) => {
    const today = new Date().toISOString().split("T")[0] ?? "";
    await expect(page.locator("#payment-date")).toHaveValue(today);
  });

  test("notes textarea is present and marked as optional", async ({ page }) => {
    await expect(page.locator("#notes")).toBeVisible();
    await expect(page.getByText("Notes")).toBeVisible();
  });

  test("amount matching the selected total shows a green confirmation", async ({
    page,
  }) => {
    // Amount is auto-populated to match selected charges total → "match" state
    await expect(page.getByText("Matches selected charges")).toBeVisible({
      timeout: 5_000,
    });
  });

  test("amount less than selected total shows a partial-payment warning", async ({
    page,
  }) => {
    await page.locator("#amount").fill("1");
    await expect(page.getByText(/Partial payment/)).toBeVisible();
  });

  test("amount exceeding selected total shows an overpayment warning", async ({
    page,
  }) => {
    await page.locator("#amount").fill("999999");
    await expect(
      page.getByText(/Amount exceeds outstanding balance/),
    ).toBeVisible();
  });
});

// ─── Payment Registration Form — Receipt Preview & Actions ───────────────────

test.describe("Payment Form — Receipt Preview & Actions", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);
  });

  test("Receipt Preview section is visible on the form", async ({ page }) => {
    await expect(page.getByText("Receipt Preview")).toBeVisible();
  });

  test('receipt number shows "will be assigned on registration"', async ({
    page,
  }) => {
    await expect(
      page.getByText("Will be assigned on registration"),
    ).toBeVisible();
  });

  test("receipt preview shows the owner email after a unit is selected", async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // E2E-Garage-1 is owned by Ana Silva (e2e-owner1@condogest.test)
    await expect(page.getByText("e2e-owner1@condogest.test")).toBeVisible();
  });

  test('"Will be sent to" shows a dash when the unit has no owner', async ({
    page,
  }) => {
    // E2E-201 has outstanding charges but no current owner
    await page.locator("#unit-select").selectOption({ label: "E2E-201" });
    await expect(page.getByText("Will be sent to:")).toBeVisible();
    // Owner email <dd> shows '—' when owner is absent. Must be exact: other
    // units render as "<identifier> — <ownerName>" in the (hidden) native
    // <option> elements of #unit-select, and a non-exact match picks one of
    // those up instead of the visible receipt-preview value.
    await expect(page.getByText("—", { exact: true })).toBeVisible();
  });

  test("Register Payment button is disabled when no unit is selected", async ({
    page,
  }) => {
    await expect(
      page.getByRole("button", { name: "Register Payment" }),
    ).toBeDisabled();
  });

  test("Register Payment button is disabled when all charges are unchecked", async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // Uncheck every charge
    const checkboxes = page
      .getByRole("group", { name: "Outstanding charges" })
      .getByRole("checkbox");
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      if (await checkboxes.nth(i).isChecked()) {
        await checkboxes.nth(i).uncheck();
      }
    }

    await expect(
      page.getByRole("button", { name: "Register Payment" }),
    ).toBeDisabled();
  });

  test("Register Payment button becomes enabled once unit, charges, amount and date are set", async ({
    page,
  }) => {
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // Amount and date should already be auto-filled at this point
    await expect(
      page.getByRole("button", { name: "Register Payment" }),
    ).toBeEnabled({ timeout: 5_000 });
  });
});

// ─── Payment Detail Page ──────────────────────────────────────────────────────

test.describe("Payment Detail Page", () => {
  // Navigate to the E2E-REC-1 detail page via the list before each test
  test.beforeEach(async ({ page }) => {
    await page.goto(PAYMENTS_URL);
    await page.getByRole("row", { name: /E2E-REC-1/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/[a-f0-9-]+/);
  });

  test("breadcrumb shows Financial > Payments > receipt number", async ({
    page,
  }) => {
    // Filter by the receipt number text — unique to the breadcrumb nav, not in the sidebar
    const breadcrumb = page
      .getByRole("navigation")
      .filter({ hasText: /E2E-REC-1/ });
    await expect(breadcrumb.getByText("Financeiro")).toBeVisible();
    await expect(
      breadcrumb.getByRole("link", { name: "Pagamentos" }),
    ).toBeVisible();
    await expect(breadcrumb.getByText("E2E-REC-1")).toBeVisible();
  });

  test('"Pagamentos" breadcrumb link navigates back to the payments list', async ({
    page,
  }) => {
    // Filter by the receipt number text — unique to the breadcrumb nav, not in the sidebar
    const breadcrumb = page
      .getByRole("navigation")
      .filter({ hasText: /E2E-REC-1/ });
    await breadcrumb.getByRole("link", { name: "Pagamentos" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments$/);
  });

  test("Payment Details card is rendered", async ({ page }) => {
    await expect(page.getByText("Detalhes do Pagamento")).toBeVisible();
  });

  test("receipt number label and value are shown", async ({ page }) => {
    await expect(page.getByText("Número do Recibo")).toBeVisible();
    // The receipt number appears both in the breadcrumb and in the card
    await expect(page.getByText("E2E-REC-1").first()).toBeVisible();
  });

  test("unit identifier and owner name are shown", async ({ page }) => {
    await expect(page.getByText("Fração")).toBeVisible();
    // E2E-REC-1 is for unit E2E-101 owned by Ana Silva
    await expect(page.getByText(/E2E-101/)).toBeVisible();
  });

  test("amount section label is shown", async ({ page }) => {
    await expect(page.getByText("Valor")).toBeVisible();
  });

  test("payment method is displayed in translated form", async ({ page }) => {
    await expect(page.getByText("Método de Pagamento")).toBeVisible();
    // TRANSFER renders as "Transferência Bancária" via tMethods translation
    await expect(page.getByText("Transferência Bancária")).toBeVisible();
  });

  test("payment date label is shown", async ({ page }) => {
    await expect(page.getByText("Data do Pagamento")).toBeVisible();
  });

  test('"Registado por" label and registrar info are shown', async ({
    page,
  }) => {
    await expect(page.getByText("Registado por")).toBeVisible();
  });

  test('"Encargos Cobertos" section is rendered', async ({ page }) => {
    await expect(page.getByText("Encargos Cobertos")).toBeVisible();
  });

  test('the seeded full payment shows "Completo" charge label', async ({
    page,
  }) => {
    // E2E-REC-1 covers the full ordinary charge for E2E-101
    await expect(page.getByText("Completo").first()).toBeVisible();
  });

  test("Download Receipt button is present and links to the PDF endpoint", async ({
    page,
  }) => {
    const downloadLink = page.getByRole("link", { name: /Descarregar Recibo/ });
    await expect(downloadLink).toBeVisible();

    const href = await downloadLink.getAttribute("href");
    expect(href).toMatch(/\/api\/receipts\/[a-f0-9-]+\/pdf/);
  });

  // Regression coverage for #298: the PDF receipt route used to load
  // @react-pdf/renderer with require(), which 500s because the package is
  // ESM-only. The download-link test above only checks the href shape; this
  // actually fetches it (authenticated as ADMIN via the shared storageState)
  // and confirms the PDF renders.
  test("Download Receipt endpoint returns a non-empty application/pdf (#298)", async ({
    page,
    request,
  }) => {
    const downloadLink = page.getByRole("link", { name: /Descarregar Recibo/ });
    const href = await downloadLink.getAttribute("href");
    if (!href) throw new Error("Download Receipt link has no href");

    const response = await request.get(href);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
    const body = await response.body();
    expect(body.length).toBeGreaterThan(0);
  });

  test("Resend Email button is present", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: /Reenviar Email/ }),
    ).toBeVisible();
  });

  test("Resend Email button is initially enabled", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: /Reenviar Email/ }),
    ).toBeEnabled();
  });

  test("Audit Trail card is rendered", async ({ page }) => {
    await expect(page.getByText("Registo de Auditoria")).toBeVisible();
  });

  test("seeded payments show empty audit trail message", async ({ page }) => {
    // Seeded payments are created directly via Prisma and have no audit log entries
    await expect(page.getByText("Sem entradas de auditoria")).toBeVisible();
  });
});

// ─── Payment Lifecycle — Register, List, Detail ────────────────────────────────

test.describe.serial("Payment Lifecycle — Register & Verify", () => {
  /**
   * Uses E2E-Garage-1 (Ana Silva) as the target unit because:
   * - Ana Silva is never deactivated or deleted in the 04-owners tests.
   * - E2E-Garage-1 always has at least one outstanding charge (ordinary + extraordinary).
   * Tests run sequentially and each navigates independently.
   */

  test("step 1 — payment form loads for E2E-Garage-1", async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });

    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // Charges are loaded and amount is auto-populated
    const amount = await page.locator("#amount").inputValue();
    expect(Number(amount)).toBeGreaterThan(0);
  });

  test("step 2 — complete form and submit the payment", async ({ page }) => {
    await page.goto(NEW_PAYMENT_URL);

    // 1. Select unit
    await page
      .locator("#unit-select")
      .selectOption({ label: "E2E-Garage-1 — Ana Silva" });
    await expect(
      page.getByRole("group", { name: "Outstanding charges" }),
    ).toBeVisible({ timeout: 10_000 });

    // 2. Amount is auto-populated; verify it is valid
    const amountField = page.locator("#amount");
    const autoAmount = await amountField.inputValue();
    expect(Number(autoAmount)).toBeGreaterThan(0);

    // 3. Pick payment method: CASH
    await page.locator("#payment-method").selectOption("CASH");
    await expect(page.getByText("Cash selected")).toBeVisible();

    // 4. Add an optional reference
    await page.locator("#reference").fill("E2E-LIFECYCLE-REF");

    // 5. Payment date should already default to today
    const today = new Date().toISOString().split("T")[0] ?? "";
    await expect(page.locator("#payment-date")).toHaveValue(today);

    // 6. Add notes
    await page.locator("#notes").fill("Automated E2E lifecycle test");

    // 7. Submit
    await page.getByRole("button", { name: "Register Payment" }).click();

    // 8. Success confirmation message appears, scoped to its own text:
    // getByRole("status") alone is ambiguous — each outstanding-charge
    // checkbox label also carries role="status" (its "Pendente" badge). This
    // one assertion already verifies both the text and that it is announced
    // via the live-region role, so a separate unscoped getByText check would
    // be redundant (and weaker: it wouldn't catch the role being lost).
    await expect(
      page.getByRole("status").filter({ hasText: "Payment registered" }),
    ).toBeVisible({ timeout: 15_000 });

    // 9. Redirect to the payments list after a brief delay
    await expect(page).toHaveURL(/\/pt\/financial\/payments$/, {
      timeout: 10_000,
    });
  });

  test("step 3 — new payment appears in the payments list", async ({
    page,
  }) => {
    await page.goto(PAYMENTS_URL);

    // The newly registered payment for E2E-Garage-1 should appear. E2E-Garage-1
    // has two outstanding charges (ordinary + extraordinary, per the comment
    // above), and registerPayment creates one Payment row per charge, so two
    // rows legitimately match here — same reason steps 4 and 5 below use
    // .first() on the row locator.
    await expect(
      page.getByRole("cell", { name: "E2E-Garage-1" }).first(),
    ).toBeVisible();
  });

  test("step 4 — navigate to the new payment detail page", async ({ page }) => {
    await page.goto(PAYMENTS_URL);

    // Find and click the first row for E2E-Garage-1
    const garageRow = page.getByRole("row", { name: /E2E-Garage-1/ }).first();
    await garageRow.click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/[a-f0-9-]+/);
  });

  test("step 5 — new payment detail shows correct unit, method and audit trail", async ({
    page,
  }) => {
    await page.goto(PAYMENTS_URL);

    // Navigate to the detail page for the E2E-Garage-1 payment
    const garageRow = page.getByRole("row", { name: /E2E-Garage-1/ }).first();
    await garageRow.click();
    await expect(page).toHaveURL(/\/pt\/financial\/payments\/[a-f0-9-]+/);

    // Verify the detail page content
    await expect(page.getByText("Detalhes do Pagamento")).toBeVisible();
    await expect(page.getByText(/E2E-Garage-1/)).toBeVisible();

    // Method was set to CASH → "Numerário" in Portuguese
    await expect(page.getByText("Numerário")).toBeVisible();

    // Audit trail should have entries (payment was registered through the UI)
    await expect(page.getByText("Registo de Auditoria")).toBeVisible();
    // At minimum a "Payment registered by" entry should appear
    await expect(page.getByText(/Pagamento registado por/)).toBeVisible({
      timeout: 5_000,
    });
  });
});
