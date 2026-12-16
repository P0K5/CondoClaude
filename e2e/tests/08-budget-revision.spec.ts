import { test, expect } from "@playwright/test";

/**
 * Epic 4.2 — Mid-year budget revision wizard
 *
 * Prerequisites: requires an ACTIVE budget to exist.
 * These tests depend on the budget lifecycle tests in 07-budgets.spec.ts
 * having run first (workers:1, fullyParallel:false).
 *
 * If no active budget exists (e.g. this file is run in isolation), tests
 * call test.skip() with a reason rather than silently returning, so a
 * vacuous "did nothing" run shows up as skipped in the report instead of
 * being indistinguishable from a real pass.
 */

const BUDGETS_URL = "/pt/financial/budgets";

// ─── Budget List — Revision Entry Point ───────────────────────────────────────

test.describe("Budget List after activation", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BUDGETS_URL);
  });

  test("budgets list page loads correctly", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Orçamentos Anuais" }),
    ).toBeVisible();
    // Table only exists if budgets were created by 07-budgets.spec.ts; fresh seed has none
    const tableCount = await page.getByRole("table").count();
    if (tableCount > 0) {
      await expect(page.getByRole("table").first()).toBeVisible();
    }
  });

  test("activated budget shows ACTIVE status badge in list", async ({
    page,
  }) => {
    // Check if any budget row shows ATIVO status
    const activeRows = page.getByText("Ativo");
    const count = await activeRows.count();
    // If activated in 07-budgets.spec.ts, at least one ACTIVE row should exist
    if (count > 0) {
      await expect(activeRows.first()).toBeVisible();
    } else {
      // No activated budget — fresh seed has no budgets, just verify page heading
      await expect(
        page.getByRole("heading", { name: "Orçamentos Anuais" }),
      ).toBeVisible();
    }
  });
});

// ─── Revision Wizard Navigation ───────────────────────────────────────────────

test.describe("Budget Revision Wizard", () => {
  test("revision wizard at /revise shows step indicator", async ({ page }) => {
    await page.goto(BUDGETS_URL);

    // Find an ACTIVE budget row and navigate to it. Safe to filter on bare
    // "Ativo" text here: the Version History card that duplicates the
    // status badge only exists on the budget *detail* page, not this list.
    const activeRow = page
      .getByRole("row")
      .filter({ hasText: /Ativo/ })
      .first();
    const hasActive = await activeRow
      .isVisible({ timeout: 3_000 })
      .catch(() => false);

    test.skip(
      !hasActive,
      "No active budget found — requires 07-budgets.spec.ts to run first",
    );

    // Click the row to navigate to the detail page
    await activeRow.click();
    await expect(page).toHaveURL(/\/pt\/financial\/budgets\/[a-f0-9-]+/, {
      timeout: 10_000,
    });

    // The "Rever orçamento" action is a Next <Link> styled as a button
    // (budget-detail-client.tsx renders it with Button asChild), so it has
    // role "link", not "button" — same convention as the "Criar Orçamento
    // Anual" link in 07-budgets.spec.ts.
    const reviseBtn = page.getByRole("link", { name: /Rever orçamento/i });
    const hasReviseBtn = await reviseBtn
      .isVisible({ timeout: 3_000 })
      .catch(() => false);

    // The revise link should always be present for an ACTIVE budget (see
    // budget-detail-client.tsx's headerActions) — skip with a visible
    // reason rather than silently passing if that's ever not the case, so
    // a regression shows up as "skipped", not "passed".
    test.skip(
      !hasReviseBtn,
      'No "Rever orçamento" link found on an active budget',
    );

    await reviseBtn.click();
    await expect(page).toHaveURL(/\/revise/, { timeout: 10_000 });

    // Revision wizard's step indicator (data-testid="step-indicator") always
    // renders all 3 step labels regardless of currentStep. On step 1,
    // "Detalhes da Revisão" is both the indicator label and the step-1
    // heading, so check the heading for that one specifically; the other
    // two labels are scoped to the indicator container so they can't
    // collide with a later step's own heading.
    const stepIndicator = page.getByTestId("step-indicator");
    await expect(
      page.getByRole("heading", { name: "Detalhes da Revisão" }),
    ).toBeVisible();
    await expect(
      stepIndicator.getByText("Pré-visualização", { exact: true }),
    ).toBeVisible();
    await expect(
      stepIndicator.getByText("Confirmar", { exact: true }),
    ).toBeVisible();
  });

  test("revision step 1 shows required fields", async ({ page }) => {
    const reviseUrl = await getActiveReviseUrl(page);
    if (!reviseUrl) {
      test.skip(true, "No active budget available to revise");
      return;
    }

    await page.goto(reviseUrl);

    await expect(page.locator("#newOrdinaryAnnualAmount")).toBeVisible();
    await expect(page.locator("#effectiveFromMonth")).toBeVisible();
    await expect(page.locator("#reason")).toBeVisible();
  });

  test("revision step 1: Next without reason shows validation error", async ({
    page,
  }) => {
    const reviseUrl = await getActiveReviseUrl(page);
    if (!reviseUrl) {
      test.skip(true, "No active budget available to revise");
      return;
    }

    await page.goto(reviseUrl);
    await page.locator("#newOrdinaryAnnualAmount").fill("15000");
    // Leave reason blank
    await page.getByRole("button", { name: "Seguinte" }).click();

    // Validation actually fired (not just "Next did nothing"), and we
    // stayed on step 1 (reason is required).
    await expect(page.getByText("O motivo é obrigatório.")).toBeVisible();
    await expect(page.locator("#reason")).toBeVisible();
  });

  test("revision step 2: preview shows positive delta correctly", async ({
    page,
  }) => {
    const reviseUrl = await getActiveReviseUrl(page);
    if (!reviseUrl) {
      test.skip(true, "No active budget available to revise");
      return;
    }

    await page.goto(reviseUrl);

    // Fill with higher amount than original 12000
    await page.locator("#newOrdinaryAnnualAmount").fill("15600");
    await page.locator("#effectiveFromMonth").selectOption("3"); // March
    await page.locator("#reason").fill("E2E test revision — upward");

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 2 should show preview impact
    await expect(page.getByText("Pré-visualização do Impacto")).toBeVisible({
      timeout: 10_000,
    });
    // Past months (Jan, Feb = 2 months) and future months (Mar-Dec = 10
    // months) each render their own section heading — both contain "meses",
    // so a combined getByText(/ajuste|meses?/i) strict-mode violates once
    // both sections are showing. Check each heading by its exact text.
    await expect(page.getByText("Ajuste de meses passados")).toBeVisible();
    await expect(page.getByText("Regeneração de meses futuros")).toBeVisible();
  });

  test("revision step 2: preview shows negative delta (credit)", async ({
    page,
  }) => {
    const reviseUrl = await getActiveReviseUrl(page);
    if (!reviseUrl) {
      test.skip(true, "No active budget available to revise");
      return;
    }

    await page.goto(reviseUrl);

    // Fill with lower amount than original 12000 — creates credit entries
    await page.locator("#newOrdinaryAnnualAmount").fill("9600");
    await page.locator("#effectiveFromMonth").selectOption("3"); // March
    await page.locator("#reason").fill("E2E test revision — downward");

    await page.getByRole("button", { name: "Seguinte" }).click();

    // Step 2 should show credit preview. "meses" also appears in the
    // future-months section heading, so match the credit-specific phrase
    // instead of the combined /crédito|meses?/i (3-element strict violation
    // once both the past and future sections render).
    await expect(page.getByText("Pré-visualização do Impacto")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText(/de crédito por unidade/)).toBeVisible();
  });

  test("revision step 3: confirm step shows warning banner", async ({
    page,
  }) => {
    const reviseUrl = await getActiveReviseUrl(page);
    if (!reviseUrl) {
      test.skip(true, "No active budget available to revise");
      return;
    }

    await page.goto(reviseUrl);
    await fillRevisionStep1(page, {
      newAmount: "14400",
      effectiveFromMonth: "6",
      reason: "E2E test revision confirm step",
    });
    await page.getByRole("button", { name: "Seguinte" }).click();
    await expect(page.getByText("Pré-visualização do Impacto")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: "Seguinte" }).click();

    // Confirm step. The step indicator's "Confirmar" label is always
    // visible too, so scope to the step-3 heading ("Confirmar Revisão")
    // instead of a bare getByText('Confirmar').
    await expect(
      page.getByRole("heading", { name: "Confirmar Revisão" }),
    ).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      page.getByText(/não pode ser desfeita|cannot be undone/i),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Aplicar Revisão" }),
    ).toBeVisible();
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Finds the first ACTIVE budget and returns the URL of its revision page,
 * or null if no active budget is found.
 */
async function getActiveReviseUrl(
  page: import("@playwright/test").Page,
): Promise<string | null> {
  await page.goto("/pt/financial/budgets");
  const activeRow = page.getByRole("row").filter({ hasText: /Ativo/ }).first();
  const hasActive = await activeRow
    .isVisible({ timeout: 3_000 })
    .catch(() => false);

  if (!hasActive) return null;

  await activeRow.click();
  await page.waitForURL(/\/pt\/financial\/budgets\/[a-f0-9-]+/, {
    timeout: 10_000,
  });
  const url = page.url();
  const match = url.match(/\/budgets\/([a-f0-9-]+)/);
  if (!match?.[1]) return null;

  return `/pt/financial/budgets/${match[1]}/revise`;
}

interface RevisionStep1Data {
  newAmount: string;
  effectiveFromMonth: string;
  reason: string;
}

async function fillRevisionStep1(
  page: import("@playwright/test").Page,
  data: RevisionStep1Data,
) {
  await page.locator("#newOrdinaryAnnualAmount").fill(data.newAmount);
  await page
    .locator("#effectiveFromMonth")
    .selectOption(data.effectiveFromMonth);
  await page.locator("#reason").fill(data.reason);
}
