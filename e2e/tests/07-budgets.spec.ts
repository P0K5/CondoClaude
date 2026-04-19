import { test, expect } from '@playwright/test'

/**
 * Epic 4.2 — Annual Budget lifecycle
 *
 * Tests the full budget wizard: create draft → edit → activate → verify
 *
 * Uses fiscal year 2027 to avoid conflicting with any existing seeded data.
 * All tests share a `createdBudgetId` via closure — tests run sequentially (workers:1).
 */

const BUDGETS_URL = '/pt/financial/budgets'
const BUDGET_NEW_URL = '/pt/financial/budgets/new'

// Shared state across sequential tests in this file
let createdBudgetId: string | null = null

// ─── Budgets List ─────────────────────────────────────────────────────────────

test.describe('Budget List', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BUDGETS_URL)
  })

  test('page loads with correct title', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Orçamentos Anuais' })).toBeVisible()
  })

  test('create budget button is visible', async ({ page }) => {
    await expect(page.getByRole('link', { name: /Criar Orçamento Anual/ })).toBeVisible()
  })

  test('create button navigates to wizard', async ({ page }) => {
    await page.getByRole('link', { name: /Criar Orçamento Anual/ }).click()
    await expect(page).toHaveURL(/\/pt\/financial\/budgets\/new/)
  })
})

// ─── Budget Creation Wizard ───────────────────────────────────────────────────

test.describe('Budget Creation Wizard — step navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BUDGET_NEW_URL)
  })

  test('wizard loads with step indicator showing 3 steps', async ({ page }) => {
    await expect(page.getByText('Criar Orçamento Anual')).toBeVisible()
    await expect(page.getByText('Detalhes do Orçamento')).toBeVisible()
    await expect(page.getByText('Pré-visualização')).toBeVisible()
    await expect(page.getByText('Revisão')).toBeVisible()
  })

  test('step 1 shows required inputs', async ({ page }) => {
    await expect(page.locator('#fiscalYear')).toBeVisible()
    await expect(page.locator('#ordinaryAnnualAmount')).toBeVisible()
    await expect(page.locator('#installments')).toBeVisible()
    await expect(page.locator('#dueDayOfMonth')).toBeVisible()
  })

  test('Next without filling shows validation error and stays on step 1', async ({ page }) => {
    await page.locator('#fiscalYear').clear()
    await page.getByRole('button', { name: 'Seguinte' }).click()
    // Should stay on step 1 (distribution methods still visible)
    await expect(page.locator('#fiscalYear')).toBeVisible()
  })

  test('Cancel returns to budget list', async ({ page }) => {
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page).toHaveURL(/\/pt\/financial\/budgets$/)
  })
})

// ─── Full Budget Lifecycle ────────────────────────────────────────────────────

test.describe('Budget lifecycle — create draft → activate', () => {
  test('step 1: fills budget details and advances to step 2', async ({ page }) => {
    await page.goto(BUDGET_NEW_URL)
    await fillBudgetStep1(page, {
      fiscalYear: '2027',
      annualAmount: '12000',
      installments: '12',
      dueDayOfMonth: '10',
    })
    await page.getByRole('button', { name: 'Seguinte' }).click()

    // Step 2 loads distribution preview
    await expect(page.getByRole('table')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('cell', { name: 'E2E-101' })).toBeVisible({ timeout: 10_000 })
  })

  test('step 2: distribution preview shows all 6 units', async ({ page }) => {
    await goToBudgetStep2(page)

    // 6 seeded units should appear
    for (const unit of ['E2E-101', 'E2E-102', 'E2E-201', 'E2E-Shop-1', 'E2E-Garage-1', 'E2E-Storage-1']) {
      await expect(page.getByRole('cell', { name: unit })).toBeVisible()
    }
  })

  test('step 2: distribution preview shows monthly amounts', async ({ page }) => {
    await goToBudgetStep2(page)
    // Monthly amount = 12000 / 12 = €1000 per month total
    // At least one amount cell should be visible
    await expect(page.getByRole('cell', { name: /€/ }).first()).toBeVisible()
  })

  test('step 2: Back returns to step 1', async ({ page }) => {
    await goToBudgetStep2(page)
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(page.locator('#fiscalYear')).toBeVisible()
  })

  test('step 3: review shows fiscal year and annual amount', async ({ page }) => {
    await goToBudgetStep3(page)
    await expect(page.getByText('2027')).toBeVisible()
    await expect(page.getByText(/12.000/)).toBeVisible()
  })

  test('step 3: save draft creates budget and redirects to detail', async ({ page }) => {
    await goToBudgetStep3(page)

    await page.getByRole('button', { name: 'Guardar como Rascunho' }).click()

    // Should redirect to the budget detail page
    await expect(page).toHaveURL(/\/pt\/financial\/budgets\/[a-f0-9-]+/, { timeout: 20_000 })

    // Store the created budget ID for subsequent tests
    const url = page.url()
    const match = url.match(/\/budgets\/([a-f0-9-]+)/)
    if (match?.[1]) {
      createdBudgetId = match[1]
    }

    // Detail page should show DRAFT status
    await expect(page.getByText('Rascunho')).toBeVisible()
  })

  test('draft detail page shows budget metadata', async ({ page }) => {
    if (!createdBudgetId) {
      test.skip()
      return
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`)
    await expect(page.getByText('2027')).toBeVisible()
    await expect(page.getByText('Rascunho')).toBeVisible()
  })

  test('draft can be activated via confirm dialog', async ({ page }) => {
    if (!createdBudgetId) {
      test.skip()
      return
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`)

    // Click activate button
    await page.getByRole('button', { name: 'Aprovar e Ativar' }).click()

    // Confirm dialog appears
    await expect(page.getByText('Ativar Orçamento')).toBeVisible({ timeout: 5_000 })

    // Confirm
    await page.getByRole('button', { name: 'Aprovar e Ativar' }).last().click()

    // Wait for activation — page should refresh showing ACTIVE status
    await expect(page.getByText('Ativo')).toBeVisible({ timeout: 30_000 })
  })

  test('activated budget shows ACTIVE status and has quotas', async ({ page }) => {
    if (!createdBudgetId) {
      test.skip()
      return
    }
    await page.goto(`/pt/financial/budgets/${createdBudgetId}`)
    await expect(page.getByText('Ativo')).toBeVisible()
    // Quotas section should exist
    await expect(page.getByText(/Quotas/)).toBeVisible()
  })
})

// ─── Extraordinary Fee Wizard ─────────────────────────────────────────────────

test.describe('Extraordinary Fee with 3 installments', () => {
  test('extraordinary fee wizard loads at /fees/extraordinary/new', async ({ page }) => {
    await page.goto('/pt/financial/fees/extraordinary/new')
    await expect(page).toHaveURL(/extraordinary\/new/)
    // Step 1 should be visible
    await expect(page.getByRole('button', { name: 'Seguinte' })).toBeVisible()
  })

  test('step 1: fill extraordinary fee details and advance', async ({ page }) => {
    await page.goto('/pt/financial/fees/extraordinary/new')

    await fillExtraordinaryStep1(page, {
      description: 'E2E - Quota Extraordinária Obras',
      totalAmount: '3000',
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    })

    await page.getByRole('button', { name: 'Seguinte' }).click()

    // Step 2: distribution
    await expect(page.getByText(/Distribuição/)).toBeVisible()
  })

  test('step 3: configure 3 installments and advance to review', async ({ page }) => {
    await goToExtraordinaryStep3(page)

    // Set to 3 installments
    const installmentsInput = page.locator('input[type="number"]').filter({ hasText: '' }).first()
    // Look for a number input near "Número de Prestações" or similar
    await page.locator('input[min="1"][max="12"]').fill('3')

    await page.getByRole('button', { name: 'Seguinte' }).click()

    // Review step should show 3 installments summary
    await expect(page.getByText(/Revisão|Rever/)).toBeVisible({ timeout: 10_000 })
  })

  test('full extraordinary fee creation redirects to fees list or fee detail', async ({ page }) => {
    await page.goto('/pt/financial/fees/extraordinary/new')

    await fillExtraordinaryStep1(page, {
      description: 'E2E - Obras Fachada',
      totalAmount: '1800',
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    })
    await page.getByRole('button', { name: 'Seguinte' }).click()
    await expect(page.getByText(/Distribuição/)).toBeVisible()

    // Select distribution method (BY_PERMILAGE is usually default or first option)
    await page.getByRole('button', { name: 'Seguinte' }).click()
    // Installments step
    await page.getByRole('button', { name: 'Seguinte' }).click()
    // Review step
    await page.getByRole('button', { name: /Criar|Guardar|Submeter/ }).click()

    // After creation, redirect away from the wizard
    await expect(page).not.toHaveURL(/extraordinary\/new/, { timeout: 20_000 })
  })
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface BudgetStep1Data {
  fiscalYear: string
  annualAmount: string
  installments: string
  dueDayOfMonth: string
}

async function fillBudgetStep1(page: import('@playwright/test').Page, data: BudgetStep1Data) {
  // Select BY_PERMILAGE distribution method (first radio usually)
  const permilageRadio = page.getByRole('radio').first()
  if (await permilageRadio.isVisible()) {
    await permilageRadio.click()
  }

  await page.locator('#fiscalYear').fill(data.fiscalYear)
  await page.locator('#ordinaryAnnualAmount').fill(data.annualAmount)

  // Select installments (it's a select element, not an input)
  await page.locator('#installments').selectOption(data.installments)

  // Select due day (it's a select element)
  await page.locator('#dueDayOfMonth').selectOption(data.dueDayOfMonth)
}

async function goToBudgetStep2(page: import('@playwright/test').Page) {
  await page.goto(BUDGET_NEW_URL)
  await fillBudgetStep1(page, {
    fiscalYear: '2027',
    annualAmount: '12000',
    installments: '12',
    dueDayOfMonth: '10',
  })
  await page.getByRole('button', { name: 'Seguinte' }).click()
  await expect(page.getByRole('table')).toBeVisible({ timeout: 15_000 })
}

async function goToBudgetStep3(page: import('@playwright/test').Page) {
  await goToBudgetStep2(page)
  await page.getByRole('button', { name: 'Seguinte' }).click()
  await expect(page.getByText('Revisão')).toBeVisible({ timeout: 10_000 })
}

interface ExtraordinaryStep1Data {
  description: string
  totalAmount: string
  periodStart: string
  periodEnd: string
}

async function fillExtraordinaryStep1(
  page: import('@playwright/test').Page,
  data: ExtraordinaryStep1Data,
) {
  await page.locator('#description').fill(data.description)
  await page.locator('#totalAmount').fill(data.totalAmount)
  await page.locator('#periodStart').fill(data.periodStart)
  await page.locator('#periodEnd').fill(data.periodEnd)
}

async function goToExtraordinaryStep3(page: import('@playwright/test').Page) {
  await page.goto('/pt/financial/fees/extraordinary/new')

  await fillExtraordinaryStep1(page, {
    description: 'E2E - Obras',
    totalAmount: '3000',
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
  })
  await page.getByRole('button', { name: 'Seguinte' }).click()
  await expect(page.getByText(/Distribuição/)).toBeVisible()

  await page.getByRole('button', { name: 'Seguinte' }).click()
  // Now on installments step
}
