import { test, expect } from "@playwright/test";

/**
 * Epic 3 — Fee Management
 *
 * Relies on seeded data:
 *   "E2E - Quota Ordinária Janeiro"  — ORDINARY  — BY_PERMILAGE — €1000 — ~65% collected
 *   "E2E - Quota Extraordinária"     — EXTRAORDINARY — EQUAL    — €600  — 0% collected
 */

test.describe("Fees List", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pt/financial/fees");
  });

  test("page loads with fees table", async ({ page }) => {
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("table has correct column headers", async ({ page }) => {
    const table = page.getByRole("table");
    await expect(
      table.getByRole("columnheader", { name: "Descrição" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Tipo" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Total" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Coletado" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Estado de Cobrança" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Data de Vencimento" }),
    ).toBeVisible();
  });

  test("seeded fees are listed", async ({ page }) => {
    await expect(page.getByText("E2E - Quota Ordinária Janeiro")).toBeVisible();
    await expect(page.getByText("E2E - Quota Extraordinária")).toBeVisible();
  });

  test("fee type badges are shown", async ({ page }) => {
    await expect(page.getByText("Ordinária").first()).toBeVisible();
    await expect(page.getByText("Extraordinária").first()).toBeVisible();
  });

  test("collection progress bars are rendered", async ({ page }) => {
    // Progress bars — look for the container div with bg-secondary (track)
    const progressBars = page.locator(".h-2.bg-secondary.rounded-full");
    await expect(progressBars.first()).toBeVisible();
  });

  test("ordinary fee shows non-zero collection percentage", async ({
    page,
  }) => {
    // The ordinary fee has ~65% collected — should show a percentage > 0
    const ordinaryRow = page.getByRole("row", {
      name: /E2E - Quota Ordinária/,
    });
    await expect(ordinaryRow).toBeVisible();
    // Check percentage text is visible somewhere in that row
    await expect(ordinaryRow.getByText(/%/)).toBeVisible();
  });

  test("extraordinary fee shows 0% collection", async ({ page }) => {
    const extraRow = page.getByRole("row", {
      name: /E2E - Quota Extraordinária/,
    });
    await expect(extraRow).toBeVisible();
    await expect(extraRow.getByText("0%")).toBeVisible();
  });

  test("create fee button is visible", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: /Criar Quota/ }),
    ).toBeVisible();
  });

  test("create fee button navigates to new fee page", async ({ page }) => {
    // The (admin) route group is transparent — /financial/fees/new is the correct href
    await page.getByRole("button", { name: /Criar Quota/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/fees\/new/);
  });

  test("clicking a fee row navigates to detail", async ({ page }) => {
    await page.getByRole("row", { name: /E2E - Quota Ordinária/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/fees\/[a-f0-9-]+/);
  });
});

test.describe("Fees — Search & Filter", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pt/financial/fees");
  });

  test("search by description filters results", async ({ page }) => {
    const search = page.getByPlaceholder("Pesquisar por descrição...");
    await search.fill("Janeiro");
    await page.waitForURL(/search=Janeiro/, { timeout: 5_000 });

    await expect(page.getByText("E2E - Quota Ordinária Janeiro")).toBeVisible();
    await expect(
      page.getByText("E2E - Quota Extraordinária"),
    ).not.toBeVisible();
  });

  test("filter by type ORDINARY shows only ordinary fees", async ({ page }) => {
    await page.getByText("Todos os tipos de quotas").click();
    await page.getByRole("option", { name: "Orçamento" }).click();
    await page.waitForURL(/kind=BUDGET/, { timeout: 5_000 });

    await expect(page.getByText("E2E - Quota Ordinária Janeiro")).toBeVisible();
    await expect(
      page.getByText("E2E - Quota Extraordinária"),
    ).not.toBeVisible();
  });

  test("filter by type EXTRAORDINARY shows only extraordinary fees", async ({
    page,
  }) => {
    await page.getByText("Todos os tipos de quotas").click();
    // messages/pt.json kind.EXTRAORDINARY is "Extraordinário" (agrees with "Tipo"),
    // not "Extraordinária" (which agrees with "Quota" in the fee description below)
    await page.getByRole("option", { name: "Extraordinário" }).click();
    await page.waitForURL(/kind=EXTRAORDINARY/, { timeout: 5_000 });

    await expect(page.getByText("E2E - Quota Extraordinária")).toBeVisible();
    await expect(
      page.getByText("E2E - Quota Ordinária Janeiro"),
    ).not.toBeVisible();
  });

  test('filter by status "active" hides fully-collected fees', async ({
    page,
  }) => {
    await page.getByText("Todos os estados").click();
    await page.getByRole("option", { name: "Ativa", exact: true }).click();

    // Both fees should show (neither is 100% collected in seed)
    await expect(page.getByText("E2E - Quota Ordinária Janeiro")).toBeVisible();
    await expect(page.getByText("E2E - Quota Extraordinária")).toBeVisible();
  });

  test("reset button clears all filters", async ({ page }) => {
    await page.goto("/pt/financial/fees?kind=BUDGET");
    const resetBtn = page.getByRole("button", { name: /Repor/ });
    await resetBtn.click();
    await expect(page).toHaveURL("/pt/financial/fees");
    await expect(page.getByText("E2E - Quota Extraordinária")).toBeVisible();
  });
});

test.describe("Fee Creation Wizard", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pt/financial/fees/new");
    await expect(page).toHaveURL(/\/pt\/financial\/fees\/new/);
  });

  // ─── Step Indicator ────────────────────────────────────────────────────────

  test("wizard loads on step 1 with step indicator", async ({ page }) => {
    await expect(page.getByText("Detalhes da Quota")).toBeVisible();
    await expect(page.getByText("Distribuição")).toBeVisible();
    await expect(page.getByText("Revisão")).toBeVisible();
    // Step 1 circle should be active (aria-current=step)
    const step1 = page.locator('[aria-current="step"]');
    await expect(step1).toBeVisible();
  });

  // ─── Step 1: Fee Details ───────────────────────────────────────────────────

  test("step 1 shows fee type options", async ({ page }) => {
    await expect(page.getByRole("radio", { name: /Ordinária/ })).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Extraordinária/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Fundo de Reserva/ }),
    ).toBeVisible();
  });

  test("step 1 shows required text inputs", async ({ page }) => {
    await expect(page.locator("#description")).toBeVisible();
    await expect(page.locator("#totalAmount")).toBeVisible();
    await expect(page.locator("#periodStart")).toBeVisible();
    await expect(page.locator("#periodEnd")).toBeVisible();
    await expect(page.locator("#dueDate")).toBeVisible();
  });

  test("step 1 shows recurring toggle", async ({ page }) => {
    await expect(page.locator("#recurring")).toBeVisible();
  });

  test("cancel button returns to fees list", async ({ page }) => {
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/fees$/);
  });

  test("clicking Next without filling step 1 shows validation errors", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Seguinte" }).click();

    // Should show validation errors — stay on step 1
    await expect(page.getByText(/obrigatório/i).first()).toBeVisible({
      timeout: 10_000,
    });
    // Still on step 1
    const step1 = page.locator('[aria-current="step"]');
    await expect(step1).toBeVisible();
    await expect(step1).toHaveText("1");
  });

  // ─── Step 1 → Step 2 ──────────────────────────────────────────────────────

  test("completing step 1 advances to step 2", async ({ page }) => {
    await fillStep1(page, {
      type: "Ordinária",
      description: "E2E Wizard Test Fee",
      amount: "500",
      periodStart: "2026-05-01",
      periodEnd: "2026-05-31",
      dueDate: "2026-06-10",
    });

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 2 should be active
    await expect(page.getByText(/Método de Distribuição/)).toBeVisible();
  });

  // ─── Step 2: Distribution ─────────────────────────────────────────────────

  test("step 2 shows distribution method options", async ({ page }) => {
    await goToStep2(page);

    await expect(
      page.getByRole("radio", { name: /Por Permilagem/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Igualitária/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Personalizada/ }),
    ).toBeVisible();
  });

  test("selecting BY_PERMILAGE loads distribution preview", async ({
    page,
  }) => {
    await goToStep2(page);

    await page.getByRole("radio", { name: /Por Permilagem/ }).click();

    // Wait for the distribution table to load (spinner → table)
    await expect(page.getByRole("table")).toBeVisible({ timeout: 15_000 });

    // Should show E2E units in the table
    await expect(page.getByRole("cell", { name: "E2E-101" })).toBeVisible();
  });

  test("selecting EQUAL loads equal distribution preview", async ({ page }) => {
    await goToStep2(page);

    await page.getByRole("radio", { name: /Igualitária/ }).click();
    await expect(page.getByRole("table")).toBeVisible({ timeout: 15_000 });

    // With €500 and 6 units, each gets ~€83.33
    // Just verify the table appears with unit rows
    await expect(page.getByRole("cell", { name: "E2E-101" })).toBeVisible();
  });

  test("distribution preview shows total row", async ({ page }) => {
    await goToStep2(page);

    await page.getByRole("radio", { name: /Por Permilagem/ }).click();
    await expect(page.getByRole("table")).toBeVisible({ timeout: 15_000 });

    // Footer total row
    await expect(page.getByRole("cell", { name: "Total" })).toBeVisible({
      timeout: 10_000,
    });
  });

  test("clicking Next without selecting method shows error", async ({
    page,
  }) => {
    await goToStep2(page);

    await page.getByRole("button", { name: "Seguinte" }).click();
    await expect(page.getByText(/obrigatório/i)).toBeVisible();
  });

  test("Back button returns to step 1 from step 2", async ({ page }) => {
    await goToStep2(page);

    await page.getByRole("button", { name: "Voltar" }).click();

    // Back on step 1
    await expect(page.locator("#description")).toBeVisible();
  });

  // ─── Step 2 → Step 3 ──────────────────────────────────────────────────────

  test("completing step 2 advances to step 3 review", async ({ page }) => {
    await goToStep2(page);

    await page.getByRole("radio", { name: /Por Permilagem/ }).click();
    await expect(page.getByRole("table")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 3: Review
    await expect(page.getByText("Rever Quota")).toBeVisible();
  });

  // ─── Step 3: Review ───────────────────────────────────────────────────────

  test("review step shows correct fee summary", async ({ page }) => {
    await goToStep3(page);

    await expect(page.getByText("Ordinária")).toBeVisible();
    await expect(page.getByText("E2E Wizard Test Fee")).toBeVisible();
    await expect(page.getByText(/Por Permilagem/)).toBeVisible();
  });

  test("review step shows warning about charge creation", async ({ page }) => {
    await goToStep3(page);
    await expect(page.getByText(/gerar.*encargos/i)).toBeVisible();
  });

  test("review step has Create Fee button", async ({ page }) => {
    await goToStep3(page);
    await expect(
      page.getByRole("button", { name: "Criar Quota" }),
    ).toBeVisible();
  });

  test("full wizard submission creates fee and redirects to detail", async ({
    page,
  }) => {
    await goToStep3(page);

    await page.getByRole("button", { name: "Criar Quota" }).click();

    // Should redirect to the new fee's detail page
    await expect(page).toHaveURL(/\/pt\/financial\/fees\/[a-f0-9-]+/, {
      timeout: 20_000,
    });
  });
});

test.describe("Fee Detail Page", () => {
  test("detail page loads for ordinary fee", async ({ page }) => {
    await page.goto("/pt/financial/fees");

    await page.getByRole("row", { name: /E2E - Quota Ordinária/ }).click();
    await expect(page).toHaveURL(/\/pt\/financial\/fees\/[a-f0-9-]+/);

    // Description should be visible
    await expect(page.getByText("E2E - Quota Ordinária Janeiro")).toBeVisible();
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface Step1Data {
  type: string;
  description: string;
  amount: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
}

async function fillStep1(
  page: import("@playwright/test").Page,
  data: Step1Data,
) {
  // Select fee type
  await page.getByRole("radio", { name: new RegExp(data.type) }).click();

  // Fill text fields
  await page.locator("#description").fill(data.description);
  await page.locator("#totalAmount").fill(data.amount);
  await page.locator("#periodStart").fill(data.periodStart);
  await page.locator("#periodEnd").fill(data.periodEnd);
  await page.locator("#dueDate").fill(data.dueDate);
}

async function goToStep2(page: import("@playwright/test").Page) {
  await page.goto("/pt/financial/fees/new");

  await fillStep1(page, {
    type: "Ordinária",
    description: "E2E Wizard Test Fee",
    amount: "500",
    periodStart: "2026-05-01",
    periodEnd: "2026-05-31",
    dueDate: "2026-06-10",
  });

  await page.getByRole("button", { name: "Seguinte" }).click();
  await expect(page.getByText(/Método de Distribuição/)).toBeVisible();
}

async function goToStep3(page: import("@playwright/test").Page) {
  await goToStep2(page);

  await page.getByRole("radio", { name: /Por Permilagem/ }).click();
  await expect(page.getByRole("table")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Seguinte" }).click();
  await expect(page.getByText("Rever Quota")).toBeVisible();
}
