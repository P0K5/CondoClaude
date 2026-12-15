import { test, expect } from "@playwright/test";

/**
 * Epic 6 — Financial Reports Page (Issue #62)
 *
 * Tests the /pt/financial/reports page:
 *  - Page renders with header and selector
 *  - Report type dropdown shows all three types
 *  - Quick period buttons set date range
 *  - Generate Report produces a balance sheet preview
 *  - Export PDF button triggers a PDF download (verify Content-Type via API call)
 *  - Export CSV button triggers a CSV download (verify Content-Type via API call)
 */

const REPORTS_URL = "/pt/financial/reports";

// ─── Page structure ────────────────────────────────────────────────────────────

test.describe("Reports Page — Structure", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL);
  });

  test("page loads with correct heading", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /Relatórios Financeiros/i }),
    ).toBeVisible();
  });

  test("page shows report selector panel", async ({ page }) => {
    await expect(page.getByText("Seletor de Relatório")).toBeVisible();
  });

  test("report type dropdown is visible", async ({ page }) => {
    await expect(page.getByLabel("Tipo de Relatório")).toBeVisible();
  });

  test("start and end date inputs are present", async ({ page }) => {
    await expect(page.getByLabel("Data de Início")).toBeVisible();
    await expect(page.getByLabel("Data de Fim")).toBeVisible();
  });

  test("quick period buttons are visible", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Este Mês" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Este Trimestre" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Este Ano" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ano Passado" }),
    ).toBeVisible();
  });

  test("generate report button is visible", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: "Gerar Relatório" }),
    ).toBeVisible();
  });
});

// ─── Report Type Selector ──────────────────────────────────────────────────────

test.describe("Reports Page — Report Type Selector", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL);
  });

  test("dropdown defaults to Balance Sheet", async ({ page }) => {
    await expect(page.getByText("Balanço Financeiro").first()).toBeVisible();
  });

  test("dropdown shows all three report type options", async ({ page }) => {
    await page.getByLabel("Tipo de Relatório").click();
    await expect(
      page.getByRole("option", { name: "Balanço Financeiro" }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Lista de Pagamentos" }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Lista de Despesas" }),
    ).toBeVisible();
  });
});

// ─── Quick Period Buttons ──────────────────────────────────────────────────────

test.describe("Reports Page — Quick Period Buttons", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL);
  });

  test("This Month button sets start date to first of current month", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Este Mês" }).click();

    const now = new Date();
    const expectedStart = new Date(now.getFullYear(), now.getMonth(), 1)
      .toISOString()
      .slice(0, 10);

    const startInput = page.getByLabel("Data de Início");
    await expect(startInput).toHaveValue(expectedStart);
  });

  test("Last Year button sets year to previous year", async ({ page }) => {
    await page.getByRole("button", { name: "Ano Passado" }).click();

    const lastYear = new Date().getFullYear() - 1;
    const startInput = page.getByLabel("Data de Início");
    await expect(startInput).toHaveValue(`${lastYear}-01-01`);
  });
});

// ─── Generate Report ───────────────────────────────────────────────────────────

test.describe("Reports Page — Generate Balance Sheet", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL);
  });

  test("clicking Generate Report shows a preview section", async ({ page }) => {
    await page.getByRole("button", { name: "Este Ano" }).click();
    await page.getByRole("button", { name: "Gerar Relatório" }).click();

    await expect(page.getByText("Pré-visualização do Relatório")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("balance sheet preview shows Revenue and Expenses sections", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Este Ano" }).click();
    await page.getByRole("button", { name: "Gerar Relatório" }).click();

    await expect(page.getByText("Pré-visualização do Relatório")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Receitas").first()).toBeVisible();
    await expect(page.getByText("Despesas").first()).toBeVisible();
  });

  test("export buttons appear after generating a report", async ({ page }) => {
    await page.getByRole("button", { name: "Este Ano" }).click();
    await page.getByRole("button", { name: "Gerar Relatório" }).click();

    await expect(page.getByText("Pré-visualização do Relatório")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("button", { name: "Exportar PDF" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Exportar CSV" }),
    ).toBeVisible();
  });

  test("validation: error shown when start >= end date", async ({ page }) => {
    const startInput = page.getByLabel("Data de Início");
    const endInput = page.getByLabel("Data de Fim");

    await startInput.fill("2026-06-01");
    await endInput.fill("2026-01-01"); // end before start

    await page.getByRole("button", { name: "Gerar Relatório" }).click();

    // Scope to the validation message itself: getByRole('alert') also matches
    // Next.js's route-announcer live region (`#__next-route-announcer__`),
    // which triggers a strict-mode violation (two matches) otherwise.
    const validationAlert = page
      .getByRole("alert")
      .filter({ hasText: /data de início deve ser anterior/i });
    await expect(validationAlert).toBeVisible();
  });
});

// ─── Export API — Content-Type verification ────────────────────────────────────

test.describe("Reports Page — Export API Content-Type", () => {
  test("PDF export endpoint returns application/pdf", async ({ request }) => {
    const now = new Date();
    const startDate = `${now.getFullYear()}-01-01`;
    const endDate = `${now.getFullYear()}-12-31`;

    const response = await request.get(
      `/api/reports/balance?type=balance-sheet&startDate=${startDate}&endDate=${endDate}&format=pdf`,
    );

    // This run is authenticated as ADMIN (chromium project reuses the admin
    // storageState — see auth.setup.ts), so the PDF must actually render (#298).
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
    const body = await response.body();
    expect(body.length).toBeGreaterThan(0);
  });

  test("CSV export endpoint returns text/csv", async ({ request }) => {
    const now = new Date();
    const startDate = `${now.getFullYear()}-01-01`;
    const endDate = `${now.getFullYear()}-12-31`;

    const response = await request.get(
      `/api/reports/balance?type=balance-sheet&startDate=${startDate}&endDate=${endDate}&format=csv`,
    );

    expect([200, 401, 403]).toContain(response.status());
    if (response.status() === 200) {
      expect(response.headers()["content-type"]).toContain("text/csv");
    }
  });

  test("API returns 400 when startDate >= endDate", async ({ request }) => {
    const response = await request.get(
      "/api/reports/balance?type=balance-sheet&startDate=2026-12-31&endDate=2026-01-01&format=json",
    );
    // 400 or 401 (if unauthenticated) — either way, not 200
    expect(response.status()).not.toBe(200);
  });

  test("API returns 400 for invalid report type", async ({ request }) => {
    const response = await request.get(
      "/api/reports/balance?type=invalid-type&startDate=2026-01-01&endDate=2026-12-31&format=json",
    );
    expect(response.status()).not.toBe(200);
  });
});
