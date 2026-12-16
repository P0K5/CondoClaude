import { test, expect } from "@playwright/test";

/**
 * Epic 2 — Unit Management (Complete Coverage)
 *
 * Seeded data from prisma/seed-e2e.ts:
 *   E2E-101      APARTMENT  1º   250‰  owner: Ana Silva     — Active
 *   E2E-102      APARTMENT  1º   250‰  owner: Bruno Costa   — Active
 *   E2E-201      APARTMENT  2º   200‰  no owner             — Active
 *   E2E-Shop-1   SHOP       R/C  150‰  no owner             — Active
 *   E2E-Garage-1 GARAGE     -1   100‰  owner: Ana Silva     — Active
 *   E2E-Storage-1 STORAGE   -1    50‰  owner: Bruno Costa   — Active
 *   Total permilage: 1000‰
 *
 * Test order is intentional — read-only first, state-mutating last.
 * Serial lifecycle blocks depend on preceding tests.
 */

const UNITS_URL = "/pt/units";

// ─── Units List ───────────────────────────────────────────────────────────────

test.describe("Units List", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(UNITS_URL);
  });

  test("page loads with units table", async ({ page }) => {
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("table has correct column headers", async ({ page }) => {
    const table = page.getByRole("table");
    await expect(
      table.getByRole("columnheader", { name: "Fração" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Tipo" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Piso" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Permilagem (‰)" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Proprietário" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Estado" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Ações" }),
    ).toBeVisible();
  });

  test("all seeded units are listed", async ({ page }) => {
    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-102")).toBeVisible();
    await expect(page.getByText("E2E-201")).toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
    await expect(page.getByText("E2E-Garage-1")).toBeVisible();
    await expect(page.getByText("E2E-Storage-1")).toBeVisible();
  });

  test("owner names are displayed in unit rows", async ({ page }) => {
    await expect(page.getByText("Ana Silva").first()).toBeVisible();
    await expect(page.getByText("Bruno Costa").first()).toBeVisible();
  });

  test("unit type badges are displayed", async ({ page }) => {
    await expect(page.getByText("Apartamento").first()).toBeVisible();
    await expect(page.getByText("Comércio").first()).toBeVisible();
    await expect(page.getByText("Garagem").first()).toBeVisible();
    await expect(page.getByText("Arrecadação").first()).toBeVisible();
  });

  test("active status badges are displayed", async ({ page }) => {
    await expect(page.getByText("Ativo").first()).toBeVisible();
  });

  test("add unit button is visible", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: /Adicionar Fração/ }),
    ).toBeVisible();
  });

  test("clicking a row navigates to unit detail", async ({ page }) => {
    await page.getByRole("row", { name: /E2E-101/ }).click();
    await expect(page).toHaveURL(/\/pt\/units\/[a-f0-9-]+/);
  });

  test("row actions dropdown has Ver, Editar and Desativar for active unit", async ({
    page,
  }) => {
    const row = page.getByRole("row", { name: /E2E-101/ });
    await row.getByRole("button").click();
    await expect(page.getByRole("menuitem", { name: "Ver" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Editar" })).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Desativar" }),
    ).toBeVisible();
    // Active units must not show Reativar or Eliminar
    await expect(
      page.getByRole("menuitem", { name: "Reativar" }),
    ).not.toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Eliminar" }),
    ).not.toBeVisible();
    await page.keyboard.press("Escape");
  });
});

// ─── Search & Filter ──────────────────────────────────────────────────────────

test.describe("Units — Search & Filter", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(UNITS_URL);
  });

  test("search by exact identifier filters to single result", async ({
    page,
  }) => {
    const search = page.getByPlaceholder("Pesquisar por fração ou piso...");
    await search.fill("E2E-101");
    await page.waitForURL(/search=E2E-101/, { timeout: 5_000 });

    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-102")).not.toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).not.toBeVisible();
  });

  test("search by partial term shows multiple matching units", async ({
    page,
  }) => {
    const search = page.getByPlaceholder("Pesquisar por fração ou piso...");
    await search.fill("E2E-Storage");
    await page.waitForURL(/search=E2E-Storage/, { timeout: 5_000 });

    await expect(page.getByText("E2E-Storage-1")).toBeVisible();
    await expect(page.getByText("E2E-101")).not.toBeVisible();
    await expect(page.getByText("E2E-Garage-1")).not.toBeVisible();
  });

  test("clearing search restores full unit list", async ({ page }) => {
    const search = page.getByPlaceholder("Pesquisar por fração ou piso...");
    await search.fill("E2E-101");
    await page.waitForURL(/search=E2E-101/, { timeout: 5_000 });
    await search.clear();
    await page.waitForURL(/\/pt\/units(\?.*)?$/, { timeout: 5_000 });

    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
  });

  test("filter by type APARTMENT shows only apartments", async ({ page }) => {
    await page.getByText("Todos os tipos").click();
    await page.getByRole("option", { name: "Apartamento" }).click();

    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-102")).toBeVisible();
    await expect(page.getByText("E2E-201")).toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).not.toBeVisible();
    await expect(page.getByText("E2E-Garage-1")).not.toBeVisible();
    await expect(page.getByText("E2E-Storage-1")).not.toBeVisible();
  });

  test("filter by type SHOP shows only shops", async ({ page }) => {
    await page.getByText("Todos os tipos").click();
    await page.getByRole("option", { name: "Comércio" }).click();

    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
    await expect(page.getByText("E2E-101")).not.toBeVisible();
    await expect(page.getByText("E2E-Garage-1")).not.toBeVisible();
  });

  test("filter by type GARAGE shows only garages", async ({ page }) => {
    await page.getByText("Todos os tipos").click();
    await page.getByRole("option", { name: "Garagem" }).click();

    await expect(page.getByText("E2E-Garage-1")).toBeVisible();
    await expect(page.getByText("E2E-101")).not.toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).not.toBeVisible();
  });

  test("filter by type STORAGE shows only storage units", async ({ page }) => {
    await page.getByText("Todos os tipos").click();
    await page.getByRole("option", { name: "Arrecadação" }).click();

    await expect(page.getByText("E2E-Storage-1")).toBeVisible();
    await expect(page.getByText("E2E-101")).not.toBeVisible();
  });

  test("filter by status active shows all active units", async ({ page }) => {
    await page.getByText("Todos os estados").click();
    await page.getByRole("option", { name: "Ativo", exact: true }).click();
    await page.waitForURL(/status=active/, { timeout: 5_000 });

    // All seeded units are active
    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
    await expect(page.getByText("E2E-Garage-1")).toBeVisible();
  });

  test("filter by status inactive shows empty state (all seeded units are active)", async ({
    page,
  }) => {
    await page.getByText("Todos os estados").click();
    await page.getByRole("option", { name: "Inativo", exact: true }).click();

    await expect(page.getByText("E2E-101")).not.toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).not.toBeVisible();
    // Empty state or no rows
    await expect(page.getByText("Sem resultados")).toBeVisible();
  });

  test("reset button clears all active filters", async ({ page }) => {
    await page.goto(`${UNITS_URL}?type=SHOP`);
    // Verify only shops visible
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
    await expect(page.getByText("E2E-101")).not.toBeVisible();

    const resetBtn = page.getByRole("button", { name: /Repor/ });
    await resetBtn.click();
    await expect(page).toHaveURL(UNITS_URL);

    await expect(page.getByText("E2E-101")).toBeVisible();
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
  });

  test("View action in row dropdown navigates to unit detail", async ({
    page,
  }) => {
    const row = page.getByRole("row", { name: /E2E-201/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Ver" }).click();
    await expect(page).toHaveURL(/\/pt\/units\/[a-f0-9-]+/);
  });
});

// ─── Unit Detail Page (read-only) ─────────────────────────────────────────────

test.describe("Unit Detail Page", () => {
  test("navigates to detail page on row click", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();
    await expect(page).toHaveURL(/\/pt\/units\/[a-f0-9-]+/);
  });

  test("breadcrumb shows unit identifier", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();
    await expect(page.getByText("E2E-101")).toBeVisible();
  });

  test("unit details card shows type, permilage and status", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    await expect(page.getByText("Detalhes da Fração")).toBeVisible();
    await expect(page.getByText("Tipo")).toBeVisible();
    await expect(page.getByText("Permilagem")).toBeVisible();
    await expect(page.getByText("Estado")).toBeVisible();
  });

  test("current owner card shows assigned owner for unit with owner", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    await expect(page.getByText("Proprietário Atual")).toBeVisible();
    // E2E-101 is owned by Ana Silva
    await expect(page.getByText("Ana Silva")).toBeVisible();
  });

  test("current owner card shows no-owner message for unassigned unit", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();

    await expect(page.getByText("Proprietário Atual")).toBeVisible();
    await expect(page.getByText("Sem proprietário atribuído.")).toBeVisible();
  });

  test("three tabs are visible", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    await expect(
      page.getByRole("tab", { name: "Resumo Financeiro" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Histórico de Pagamentos" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Histórico de Proprietários" }),
    ).toBeVisible();
  });

  test("edit button is visible in detail header", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();
    await expect(page.getByRole("button", { name: /Editar/ })).toBeVisible();
  });

  test("more actions dropdown has Desativar for active unit", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    // The More Actions button is in the PageHeader actions section
    const moreBtn = page.getByRole("button", {
      name: /Mais ações|More Actions/,
    });
    await moreBtn.click();
    await expect(page.getByRole("menuitem", { name: "Desativar" })).toBeVisible(
      { timeout: 5_000 },
    );
    await page.keyboard.press("Escape");
  });

  test("owner history tab renders", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    await page.getByRole("tab", { name: "Histórico de Proprietários" }).click();
    // Tab panel should be visible and contain seed history rows
    await expect(page.getByRole("tabpanel")).toBeVisible();
  });
});

// ─── Unit Detail — Owner Management ──────────────────────────────────────────

test.describe("Unit Detail — Owner Management", () => {
  test("unit with owner shows Alterar Proprietário and Remover Proprietário", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-101/ }).click();

    await expect(
      page.getByRole("button", { name: "Alterar Proprietário" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Remover Proprietário" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Atribuir Proprietário" }),
    ).not.toBeVisible();
  });

  test("unit without owner shows only Atribuir Proprietário", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();

    await expect(
      page.getByRole("button", { name: "Atribuir Proprietário" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Alterar Proprietário" }),
    ).not.toBeVisible();
    await expect(
      page.getByRole("button", { name: "Remover Proprietário" }),
    ).not.toBeVisible();
  });

  test("Atribuir Proprietário opens dialog with correct title", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();
    await page.getByRole("button", { name: "Atribuir Proprietário" }).click();

    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Atribuir Proprietário" }),
    ).toBeVisible();
  });

  test("Atribuir dialog has user select with placeholder", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();
    await page.getByRole("button", { name: "Atribuir Proprietário" }).click();

    await expect(page.getByText("Pesquisar proprietários...")).toBeVisible();
  });

  test("Alterar Proprietário opens dialog with correct title", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-102/ }).click();
    await page.getByRole("button", { name: "Alterar Proprietário" }).click();

    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Alterar Proprietário" }),
    ).toBeVisible();
  });

  test("Remover Proprietário opens confirmation dialog", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-102/ }).click();
    await page.getByRole("button", { name: "Remover Proprietário" }).click();

    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("cancelling remove owner dialog keeps owner assigned", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-102/ }).click();
    await page.getByRole("button", { name: "Remover Proprietário" }).click();

    await page.getByRole("button", { name: "Cancelar" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible();
    // Owner still shown
    await expect(page.getByText("Bruno Costa")).toBeVisible();
  });

  test("can assign an owner to a unit without one", async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();
    await page.getByRole("button", { name: "Atribuir Proprietário" }).click();

    // Select Ana Silva from the dropdown
    await page.getByText("Pesquisar proprietários...").click();
    await page.getByRole("option", { name: /Ana Silva/ }).click();

    await page.getByRole("button", { name: "Confirmar" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    // Owner now appears in the owner card
    await expect(page.getByText("Ana Silva")).toBeVisible({ timeout: 10_000 });
    // Assign button replaced by Alterar + Remover
    await expect(
      page.getByRole("button", { name: "Alterar Proprietário" }),
    ).toBeVisible();
  });

  test("can remove an owner from a unit", async ({ page }) => {
    // E2E-102 has Bruno Costa as owner
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-102/ }).click();
    await page.getByRole("button", { name: "Remover Proprietário" }).click();

    // Confirm removal
    await page
      .getByRole("button", { name: "Remover Proprietário" })
      .last()
      .click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    // Unit now shows as unassigned
    await expect(page.getByText("Sem proprietário atribuído.")).toBeVisible({
      timeout: 10_000,
    });
    // Assign button appears
    await expect(
      page.getByRole("button", { name: "Atribuir Proprietário" }),
    ).toBeVisible();
  });

  test("can change owner on a unit that already has one", async ({ page }) => {
    // E2E-201 gets Ana Silva assigned earlier in this suite — change to Bruno Costa
    await page.goto(UNITS_URL);
    await page.getByRole("row", { name: /E2E-201/ }).click();
    await page.getByRole("button", { name: "Alterar Proprietário" }).click();

    // Select Bruno Costa (Ana Silva is excluded from options as current owner)
    await page.getByText("Pesquisar proprietários...").click();
    await page.getByRole("option", { name: /Bruno Costa/ }).click();

    await page.getByRole("button", { name: "Confirmar" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Bruno Costa")).toBeVisible({
      timeout: 10_000,
    });
  });
});

// ─── Add Unit Dialog ──────────────────────────────────────────────────────────

test.describe("Add Unit — Dialog", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(UNITS_URL);
    await page.getByRole("button", { name: /Adicionar Fração/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("dialog shows correct title", async ({ page }) => {
    await expect(
      page.getByRole("dialog").getByText("Adicionar Fração"),
    ).toBeVisible();
  });

  test("required fields are visible (identifier, type, permilage)", async ({
    page,
  }) => {
    await expect(page.locator("#identifier")).toBeVisible();
    await expect(page.locator("#type")).toBeVisible();
    await expect(page.locator("#permilage")).toBeVisible();
  });

  test("optional fields are visible (floor, area, owner)", async ({ page }) => {
    await expect(page.locator("#floor")).toBeVisible();
    await expect(page.locator("#area")).toBeVisible();
    await expect(
      page.getByText("Pesquisar ou selecionar proprietário..."),
    ).toBeVisible();
  });

  test("type select has all four unit type options", async ({ page }) => {
    await page.locator("#type").click();
    await expect(
      page.getByRole("option", { name: "Apartamento" }),
    ).toBeVisible();
    await expect(page.getByRole("option", { name: "Comércio" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Garagem" })).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Arrecadação" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("cancel button closes dialog", async ({ page }) => {
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
  });

  test("submitting with empty fields shows validation and keeps dialog open", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Criar Fração" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("current permilage total is displayed in the form", async ({ page }) => {
    await expect(page.getByText(/Total atual/i)).toBeVisible();
  });

  test("permilage exceeding 1000 shows warning banner", async ({ page }) => {
    // All 1000‰ is already used by seeded data — adding any value triggers warning
    await page.locator("#identifier").fill("E2E-WarnTest");
    await page.locator("#permilage").fill("1");
    await expect(page.getByText(/permilagem total excede 1000/i)).toBeVisible();
  });

  test("can create a unit with all required fields", async ({ page }) => {
    await page.locator("#identifier").fill("E2E-NewUnit");
    await page.locator("#type").click();
    await page.getByRole("option", { name: "Garagem" }).click();
    await page.locator("#permilage").fill("5");

    await page.getByRole("button", { name: "Criar Fração" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("E2E-NewUnit")).toBeVisible({
      timeout: 10_000,
    });
  });

  test("can create a unit with optional owner assigned at creation", async ({
    page,
  }) => {
    await page.locator("#identifier").fill("E2E-WithOwner");
    await page.locator("#type").click();
    await page.getByRole("option", { name: "Arrecadação" }).click();
    await page.locator("#permilage").fill("3");

    // Assign owner via the owner select
    await page.getByText("Pesquisar ou selecionar proprietário...").click();
    await page.getByRole("option", { name: /Ana Silva/ }).click();

    await page.getByRole("button", { name: "Criar Fração" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("E2E-WithOwner")).toBeVisible({
      timeout: 10_000,
    });
    // Owner column shows Ana Silva in the new row
    const newRow = page.getByRole("row", { name: /E2E-WithOwner/ });
    await expect(newRow.getByText("Ana Silva")).toBeVisible();
  });
});

// ─── Edit Unit Dialog ─────────────────────────────────────────────────────────

test.describe("Edit Unit — Dialog", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Shop-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Editar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("edit dialog shows correct title", async ({ page }) => {
    await expect(
      page.getByRole("dialog").getByText("Editar Fração"),
    ).toBeVisible();
  });

  test("identifier field is pre-filled with current value", async ({
    page,
  }) => {
    await expect(page.locator("#identifier")).toHaveValue("E2E-Shop-1");
  });

  test("cancel closes dialog without saving", async ({ page }) => {
    await page.locator("#identifier").fill("should-not-save");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    // Original name still in table
    await expect(page.getByText("E2E-Shop-1")).toBeVisible();
    await expect(page.getByText("should-not-save")).not.toBeVisible();
  });

  test("can update unit floor value", async ({ page }) => {
    await page.locator("#floor").clear();
    await page.locator("#floor").fill("T");

    await page.getByRole("button", { name: "Atualizar Fração" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    // Unit still in list (identifier unchanged)
    await expect(page.getByText("E2E-Shop-1")).toBeVisible({ timeout: 10_000 });
  });

  test("can update unit identifier", async ({ page }) => {
    await page.locator("#identifier").clear();
    await page.locator("#identifier").fill("E2E-Shop-1-Renamed");

    await page.getByRole("button", { name: "Atualizar Fração" }).click();

    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("E2E-Shop-1-Renamed")).toBeVisible({
      timeout: 10_000,
    });

    // Restore original name so subsequent tests are unaffected
    const row = page.getByRole("row", { name: /E2E-Shop-1-Renamed/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Editar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.locator("#identifier").clear();
    await page.locator("#identifier").fill("E2E-Shop-1");
    await page.getByRole("button", { name: "Atualizar Fração" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
  });
});

// ─── Unit Lifecycle — Deactivate / Activate / Delete ─────────────────────────
//
// Serial block: tests run in order and share accumulated state.
// Uses E2E-Storage-1 for deactivate/activate and creates E2E-ToDelete for deletion.

test.describe.serial("Unit Lifecycle — Deactivate / Activate / Delete", () => {
  // ── Deactivate ──

  test("Desativar confirmation dialog appears on row dropdown click", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await expect(page.getByRole("menuitem", { name: "Desativar" })).toBeVisible(
      { timeout: 5_000 },
    );
    await page.getByRole("menuitem", { name: "Desativar" }).click();

    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 5_000 });
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: /Desativar/ }),
    ).toBeVisible();
  });

  test("cancelling Desativar keeps unit active", async ({ page }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Desativar" }).click();

    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    await expect(
      page.getByRole("row", { name: /E2E-Storage-1/ }).getByText("Ativo"),
    ).toBeVisible();
  });

  test("confirming Desativar marks unit as Inativo in the table", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Desativar" }).click();

    // Confirm button inside dialog (last "Desativar" on the page)
    await page.getByRole("button", { name: "Desativar" }).last().click();

    await expect(
      page.getByRole("row", { name: /E2E-Storage-1/ }).getByText("Inativo"),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("inactive unit row shows Reativar and Eliminar — not Desativar", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();

    await expect(
      page.getByRole("menuitem", { name: "Reativar" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Eliminar" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Desativar" }),
    ).not.toBeVisible();

    await page.keyboard.press("Escape");
  });

  // ── Activate ──

  test("Reativar confirmation dialog appears on row dropdown click", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Reativar" }).click();

    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("cancelling Reativar keeps unit inactive", async ({ page }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Reativar" }).click();

    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    await expect(
      page.getByRole("row", { name: /E2E-Storage-1/ }).getByText("Inativo"),
    ).toBeVisible();
  });

  test("confirming Reativar marks unit as Ativo again", async ({ page }) => {
    await page.goto(UNITS_URL);
    const row = page.getByRole("row", { name: /E2E-Storage-1/ });
    await row.getByRole("button").click();
    await page.getByRole("menuitem", { name: "Reativar" }).click();

    await page.getByRole("button", { name: "Reativar" }).last().click();

    await expect(
      page.getByRole("row", { name: /E2E-Storage-1/ }).getByText("Ativo"),
    ).toBeVisible({ timeout: 10_000 });
  });

  // ── Delete ──

  test("can create, deactivate, and delete a unit end-to-end", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);

    // 1. Create a disposable unit
    await page.getByRole("button", { name: /Adicionar Fração/ }).click();
    await page.locator("#identifier").fill("E2E-ToDelete");
    await page.locator("#type").click();
    await page.getByRole("option", { name: "Arrecadação" }).click();
    await page.locator("#permilage").fill("1");
    await page.getByRole("button", { name: "Criar Fração" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("E2E-ToDelete")).toBeVisible({
      timeout: 10_000,
    });

    // 2. Deactivate it (required before deletion)
    await page
      .getByRole("row", { name: /E2E-ToDelete/ })
      .getByRole("button")
      .click();
    await page.getByRole("menuitem", { name: "Desativar" }).click();
    await page.getByRole("button", { name: "Desativar" }).last().click();
    await expect(
      page.getByRole("row", { name: /E2E-ToDelete/ }).getByText("Inativo"),
    ).toBeVisible({ timeout: 10_000 });

    // 3. Delete it
    await page
      .getByRole("row", { name: /E2E-ToDelete/ })
      .getByRole("button")
      .click();
    await page.getByRole("menuitem", { name: "Eliminar" }).click();
    // Wait for dialog, type confirmation, then click Eliminar
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByPlaceholder("E2E-ToDelete").fill("E2E-ToDelete");
    await page.getByRole("button", { name: "Eliminar" }).last().click();

    // 4. Unit no longer in table
    await expect(
      page.getByRole("row", { name: /E2E-ToDelete/ }),
    ).not.toBeVisible({ timeout: 10_000 });
  });

  // ── Deactivate from detail page ──

  test("Desativar from unit detail page redirects to list and unit is inactive", async ({
    page,
  }) => {
    await page.goto(UNITS_URL);
    // Navigate to E2E-Storage-1 detail page (already reactivated in previous serial tests)
    await page.getByRole("row", { name: /E2E-Storage-1/ }).click();
    await expect(page).toHaveURL(/\/pt\/units\/[a-f0-9-]+/);

    // Open More Actions dropdown — same locator as the "more actions dropdown
    // has Desativar for active unit" test above (aria-label from unit-detail-client.tsx)
    await page.getByRole("button", { name: /Mais ações|More Actions/ }).click();
    await page.getByRole("menuitem", { name: "Desativar" }).click();

    // Confirm, scoped to the confirmation dialog
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Desativar" })
      .click();

    // After deactivation the action redirects to the units list
    await expect(page).toHaveURL(/\/pt\/units/, { timeout: 10_000 });

    // Unit shows as Inativo in the list
    await expect(
      page.getByRole("row", { name: /E2E-Storage-1/ }).getByText("Inativo"),
    ).toBeVisible({ timeout: 10_000 });
  });
});
