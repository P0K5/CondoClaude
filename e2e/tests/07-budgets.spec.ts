import { test, expect } from "@playwright/test";

/**
 * Epic 4.2 — Annual Budget lifecycle
 *
 * Tests the full budget wizard: create draft → edit → activate → verify
 *
 * The create-mode wizard has four steps (see budget-wizard-client.tsx and
 * its Jest test suite): "Orçamento" (fiscal year + annual amount, with the
 * planned-expenses editor inline below it), "Distribuição" (method,
 * installments, due day, reserve fund %, penalty, notes), "Pré-visualização"
 * (per-unit distribution table) and "Revisão" (summary + save as draft).
 * Edit mode skips the standalone preview screen (3 steps).
 *
 * Uses fiscal year 2027 to avoid conflicting with any existing seeded data.
 * All tests share a `createdBudgetId` via closure — tests run sequentially (workers:1).
 */

const BUDGETS_URL = "/pt/financial/budgets";
const BUDGET_NEW_URL = "/pt/financial/budgets/new";

// Fiscal year + annual amount shared by every lifecycle test below, so a
// seed-data or fiscal-year-guard change only needs updating here.
const TEST_FISCAL_YEAR = "2027";
const TEST_ANNUAL_AMOUNT = "12000";

// Shared state across sequential tests in this file
let createdBudgetId: string | null = null;

// ─── Budgets List ─────────────────────────────────────────────────────────────

test.describe("Budget List", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BUDGETS_URL);
  });

  test("page loads with correct title", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Orçamentos Anuais" }),
    ).toBeVisible();
  });

  test("create budget button is visible", async ({ page }) => {
    await expect(
      page.getByRole("link", { name: /Criar Orçamento Anual/ }),
    ).toBeVisible();
  });

  test("create button navigates to wizard", async ({ page }) => {
    await page.getByRole("link", { name: /Criar Orçamento Anual/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/budgets\/new/);
  });
});

// ─── Budget Creation Wizard ───────────────────────────────────────────────────

test.describe("Budget Creation Wizard — step navigation", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BUDGET_NEW_URL);
  });

  test("wizard loads with step indicator for all 4 steps", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Criar Orçamento Anual", level: 1 }),
    ).toBeVisible();
    // Scoped to the step-indicator container (data-testid="step-indicator"
    // on StepIndicator) rather than a bare page-wide text match: exact text
    // alone is not a contract against future step content reusing these
    // short words, only the indicator itself is guaranteed to show them.
    const stepIndicator = page.getByTestId("step-indicator");
    await expect(
      stepIndicator.getByText("Orçamento", { exact: true }),
    ).toBeVisible();
    await expect(
      stepIndicator.getByText("Distribuição", { exact: true }),
    ).toBeVisible();
    await expect(
      stepIndicator.getByText("Pré-visualização", { exact: true }),
    ).toBeVisible();
    await expect(
      stepIndicator.getByText("Revisão", { exact: true }),
    ).toBeVisible();
  });

  test("step 1 shows budget detail inputs and the planned expenses section", async ({
    page,
  }) => {
    // Distribution method, installments and due day live on step 2, not step 1.
    await expect(page.locator("#fiscalYear")).toBeVisible();
    await expect(page.locator("#ordinaryAnnualAmount")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "+ Adicionar Categoria" }),
    ).toBeVisible();
  });

  test("Next without filling the amount shows a validation error and stays on step 1", async ({
    page,
  }) => {
    await page.locator("#ordinaryAnnualAmount").fill("");
    await page.getByRole("button", { name: "Seguinte" }).click();
    await expect(page.getByText("O valor anual é obrigatório")).toBeVisible();
    // Should stay on step 1
    await expect(page.locator("#fiscalYear")).toBeVisible();
  });

  test("Cancel returns to budget list", async ({ page }) => {
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/budgets$/);
  });
});

// ─── Full Budget Lifecycle ────────────────────────────────────────────────────

test.describe("Budget lifecycle — create draft → activate", () => {
  test("step 1: fills budget details and advances to step 2 (distribution)", async ({
    page,
  }) => {
    await page.goto(BUDGET_NEW_URL);
    await fillBudgetStep1(page, {
      fiscalYear: TEST_FISCAL_YEAR,
      annualAmount: TEST_ANNUAL_AMOUNT,
    });
    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 2: distribution method + collection settings. Named, not just
    // role: there is only one radiogroup in this wizard today, but a bare
    // role query doesn't prove it's *this* step's radiogroup.
    await expect(
      page.getByRole("radiogroup", { name: "Método de Distribuição" }),
    ).toBeVisible();
  });

  test("step 2: Next without a distribution method shows a validation error", async ({
    page,
  }) => {
    await goToBudgetDistributionStep(page);
    // The validation path only triggers if no method is pre-selected —
    // confirm that precondition instead of assuming it. Scoped to this
    // step's radiogroup, not every radio on the page.
    await expect(
      page
        .getByRole("radiogroup", { name: "Método de Distribuição" })
        .getByRole("radio", { checked: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Seguinte" }).click();
    await expect(
      page.getByText("O método de distribuição é obrigatório"),
    ).toBeVisible();
  });

  test("step 2: Back returns to step 1", async ({ page }) => {
    await goToBudgetDistributionStep(page);
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page.locator("#fiscalYear")).toBeVisible();
  });

  test("step 3: distribution preview shows all 6 units", async ({ page }) => {
    await goToBudgetPreviewStep(page);

    // 6 seeded units should appear
    for (const unit of [
      "E2E-101",
      "E2E-102",
      "E2E-201",
      "E2E-Shop-1",
      "E2E-Garage-1",
      "E2E-Storage-1",
    ]) {
      await expect(page.getByRole("cell", { name: unit })).toBeVisible();
    }
  });

  test("step 3: distribution preview shows monthly amounts", async ({
    page,
  }) => {
    await goToBudgetPreviewStep(page);
    // Monthly amount = 12000 / 12 = €1000 per month total
    // At least one amount cell should be visible
    await expect(page.getByRole("cell", { name: /€/ }).first()).toBeVisible();
  });

  test("step 4: review shows fiscal year and annual amount", async ({
    page,
  }) => {
    await goToBudgetReviewStep(page);
    await expect(page.getByText(TEST_FISCAL_YEAR)).toBeVisible();
    // Scoped to the summary's <dd> — the distribution table below also
    // shows a "12 000,00 €" total, so a bare getByText would strict-mode
    // violate on the two equal, separately-rendered totals.
    await expect(
      page.getByRole("definition").filter({ hasText: /12.000/ }),
    ).toBeVisible();
  });

  test("step 4: save draft creates budget and redirects to detail", async ({
    page,
  }) => {
    await goToBudgetReviewStep(page);

    await page.getByRole("button", { name: "Guardar como Rascunho" }).click();

    // Should redirect to the budget detail page
    await expect(page).toHaveURL(/\/pt\/financial\/budgets\/[a-f0-9-]+/, {
      timeout: 20_000,
    });

    // Store the created budget ID for subsequent tests
    const url = page.url();
    const match = url.match(/\/budgets\/([a-f0-9-]+)/);
    if (match?.[1]) {
      createdBudgetId = match[1];
    }

    // Detail page should show DRAFT status, scoped via mainStatusBadge —
    // see its comment for why a bare exact-text match is ambiguous here.
    await expect(mainStatusBadge(page, "Rascunho")).toBeVisible();
  });

  test("draft detail page shows budget metadata", async ({ page }) => {
    if (!createdBudgetId) {
      test.skip();
      return;
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`);
    await expect(
      page.getByRole("heading", {
        name: new RegExp(`Ano Fiscal ${TEST_FISCAL_YEAR}`),
      }),
    ).toBeVisible();
    await expect(mainStatusBadge(page, "Rascunho")).toBeVisible();
  });

  test("draft can be activated via confirm dialog", async ({ page }) => {
    if (!createdBudgetId) {
      test.skip();
      return;
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`);

    // Click activate button
    await page.getByRole("button", { name: "Aprovar e Ativar" }).click();

    // Confirm dialog appears
    await expect(page.getByText("Ativar Orçamento")).toBeVisible({
      timeout: 5_000,
    });

    // Confirm
    await page.getByRole("button", { name: "Aprovar e Ativar" }).last().click();

    // Wait for activation — page should refresh showing ACTIVE status.
    await expect(mainStatusBadge(page, "Ativo")).toBeVisible({
      timeout: 30_000,
    });
  });

  test("activated budget shows ACTIVE status and has quotas", async ({
    page,
  }) => {
    if (!createdBudgetId) {
      test.skip();
      return;
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`);
    await expect(mainStatusBadge(page, "Ativo")).toBeVisible();
    // Quotas section should exist. Scoped to the heading — "Quotas" is
    // also the sidebar nav link's text and its sr-only duplicate.
    await expect(page.getByRole("heading", { name: "Quotas" })).toBeVisible();
  });
});

// ─── Extraordinary Fee Wizard ─────────────────────────────────────────────────

test.describe("Extraordinary Fee with 3 installments", () => {
  test("extraordinary fee wizard loads at /fees/extraordinary/new", async ({
    page,
  }) => {
    await page.goto("/pt/financial/fees/extraordinary/new");
    await expect(page).toHaveURL(/extraordinary\/new/);
    // Step 1 should be visible
    await expect(page.getByRole("button", { name: "Seguinte" })).toBeVisible();
  });

  test("step 1: fill extraordinary fee details and advance", async ({
    page,
  }) => {
    await page.goto("/pt/financial/fees/extraordinary/new");

    await fillExtraordinaryStep1(page, {
      description: "E2E - Quota Extraordinária Obras",
      totalAmount: "3000",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
    });

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 2: distribution — scoped to the step heading, not the
    // step-indicator label. Both contain "Distribuição" (the indicator
    // label is exactly that word; the heading is "Método de Distribuição"),
    // so a bare `getByText(/Distribuição/)` hits a strict-mode violation.
    await expect(
      page.getByRole("heading", { name: "Método de Distribuição" }),
    ).toBeVisible();
  });

  test("step 3: configure 3 installments and advance to review", async ({
    page,
  }) => {
    await goToExtraordinaryStep3(page);

    await page.locator("#numberOfInstallments").fill("3");

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Review step should show the "Rever e Confirmar" heading
    await expect(
      page.getByRole("heading", { name: "Rever e Confirmar" }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("full extraordinary fee creation redirects to fees list or fee detail", async ({
    page,
  }) => {
    await page.goto("/pt/financial/fees/extraordinary/new");

    await fillExtraordinaryStep1(page, {
      description: "E2E - Obras Fachada",
      totalAmount: "1800",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
    });
    await page.getByRole("button", { name: "Seguinte" }).click();
    await expect(
      page.getByRole("heading", { name: "Método de Distribuição" }),
    ).toBeVisible();

    // BY_PERMILAGE is the default distribution method — no selection needed
    await page.getByRole("button", { name: "Seguinte" }).click();
    // Installments step (default: 1 installment, today's due date — both valid)
    await page.getByRole("button", { name: "Seguinte" }).click();
    // Review step
    await page.getByRole("button", { name: "Confirmar e Criar" }).click();

    // After creation, redirect away from the wizard
    await expect(page).not.toHaveURL(/extraordinary\/new/, { timeout: 20_000 });
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

// The budget detail page always renders a "Version History" card, which
// shows its own copy of the same status badge next to each version (e.g.
// "v1 Rascunho (atual)") — so an exact-text match on the status alone is
// ambiguous, and `.first()` on an unscoped locator relies on DOM order
// rather than a real contract. Scope to the header's status row
// (data-testid="budget-status-main" on budget-detail-client.tsx) instead,
// which structurally excludes the Version History card.
function mainStatusBadge(
  page: import("@playwright/test").Page,
  status: string,
) {
  return page
    .getByTestId("budget-status-main")
    .getByText(status, { exact: true });
}

interface BudgetStep1Data {
  fiscalYear: string;
  annualAmount: string;
}

async function fillBudgetStep1(
  page: import("@playwright/test").Page,
  data: BudgetStep1Data,
) {
  await page.locator("#fiscalYear").fill(data.fiscalYear);
  await page.locator("#ordinaryAnnualAmount").fill(data.annualAmount);
}

async function goToBudgetDistributionStep(
  page: import("@playwright/test").Page,
  data: BudgetStep1Data = {
    fiscalYear: TEST_FISCAL_YEAR,
    annualAmount: TEST_ANNUAL_AMOUNT,
  },
) {
  await page.goto(BUDGET_NEW_URL);
  await fillBudgetStep1(page, data);
  await page.getByRole("button", { name: "Seguinte" }).click();
  await expect(
    page.getByRole("radiogroup", { name: "Método de Distribuição" }),
  ).toBeVisible();
}

async function goToBudgetPreviewStep(page: import("@playwright/test").Page) {
  await goToBudgetDistributionStep(page);
  // Installments (12), due day (10) and reserve fund % all have valid
  // pre-filled defaults — only the distribution method needs picking.
  // Scoped to the distribution radiogroup so a missing/renamed option
  // fails here with a clear "radio not found in this group" error instead
  // of silently matching an unrelated radio elsewhere on the page.
  const distributionGroup = page.getByRole("radiogroup", {
    name: "Método de Distribuição",
  });
  await expect(distributionGroup).toBeVisible();
  await distributionGroup
    .getByRole("radio", { name: /Por Permilagem/ })
    .click();
  await page.getByRole("button", { name: "Seguinte" }).click();
  // Wait for a known unit's cell rather than a bare table role: a second
  // table on this step would make the role query ambiguous.
  await expect(page.getByRole("cell", { name: "E2E-101" })).toBeVisible({
    timeout: 15_000,
  });
}

async function goToBudgetReviewStep(page: import("@playwright/test").Page) {
  await goToBudgetPreviewStep(page);
  await page.getByRole("button", { name: "Seguinte" }).click();
  await expect(
    page.getByRole("heading", { name: "Rever e Guardar como Rascunho" }),
  ).toBeVisible({ timeout: 10_000 });
}

interface ExtraordinaryStep1Data {
  description: string;
  totalAmount: string;
  periodStart: string;
  periodEnd: string;
}

async function fillExtraordinaryStep1(
  page: import("@playwright/test").Page,
  data: ExtraordinaryStep1Data,
) {
  await page.locator("#description").fill(data.description);
  await page.locator("#totalAmount").fill(data.totalAmount);
  await page.locator("#periodStart").fill(data.periodStart);
  await page.locator("#periodEnd").fill(data.periodEnd);
}

async function goToExtraordinaryStep3(page: import("@playwright/test").Page) {
  await page.goto("/pt/financial/fees/extraordinary/new");

  await fillExtraordinaryStep1(page, {
    description: "E2E - Obras",
    totalAmount: "3000",
    periodStart: "2026-01-01",
    periodEnd: "2026-12-31",
  });
  await page.getByRole("button", { name: "Seguinte" }).click();
  await expect(
    page.getByRole("heading", { name: "Método de Distribuição" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Seguinte" }).click();
  // Now on installments step
}
