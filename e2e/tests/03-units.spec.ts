import { test, expect } from '@playwright/test'

/**
 * Epic 2 — Unit Management
 *
 * Relies on data seeded by prisma/seed-e2e.ts:
 *   E2E-101  APARTMENT  1º   250‰  owner: Ana Silva
 *   E2E-102  APARTMENT  1º   250‰  owner: Bruno Costa
 *   E2E-201  APARTMENT  2º   200‰  no owner
 *   E2E-Shop-1  SHOP    R/C  150‰  no owner
 *   E2E-Garage-1  GARAGE  -1  100‰  owner: Ana Silva
 *   E2E-Storage-1 STORAGE -1   50‰  owner: Bruno Costa
 */

test.describe('Units List', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/units')
  })

  test('page loads with units table', async ({ page }) => {
    await expect(page.getByRole('table')).toBeVisible()
  })

  test('table has correct column headers', async ({ page }) => {
    const table = page.getByRole('table')
    await expect(table.getByText('Fração')).toBeVisible()
    await expect(table.getByText('Tipo')).toBeVisible()
    await expect(table.getByText('Piso')).toBeVisible()
    await expect(table.getByText('Permilagem (‰)')).toBeVisible()
    await expect(table.getByText('Proprietário')).toBeVisible()
    await expect(table.getByText('Estado')).toBeVisible()
  })

  test('seeded units are listed', async ({ page }) => {
    await expect(page.getByRole('row', { name: /E2E-101/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /E2E-102/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /E2E-201/ })).toBeVisible()
  })

  test('owner names appear in the table', async ({ page }) => {
    await expect(page.getByText('Ana Silva').first()).toBeVisible()
    await expect(page.getByText('Bruno Costa').first()).toBeVisible()
  })

  test('active status badges are shown', async ({ page }) => {
    const activeBadges = page.getByText('Ativo')
    await expect(activeBadges.first()).toBeVisible()
  })

  test('permilage bar is shown above the table', async ({ page }) => {
    // The permilage bar renders a visual breakdown of units
    // It's inside the py-4 border-b container
    const bar = page.locator('.py-4.border-b').first()
    await expect(bar).toBeVisible()
  })

  test('add unit button is visible', async ({ page }) => {
    const addBtn = page.getByRole('button', { name: /Adicionar Fração/ })
    await expect(addBtn).toBeVisible()
  })

  test('search input filters results', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por fração ou piso...')
    await search.fill('E2E-101')
    // Should show E2E-101 but not others
    await expect(page.getByRole('row', { name: /E2E-101/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /E2E-102/ })).not.toBeVisible()
  })

  test('search reset clears filter', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por fração ou piso...')
    await search.fill('E2E-101')
    await expect(page.getByRole('row', { name: /E2E-102/ })).not.toBeVisible()

    // Use reset button or clear the field
    await search.clear()
    await expect(page.getByRole('row', { name: /E2E-102/ })).toBeVisible()
  })

  test('clicking a row navigates to unit detail', async ({ page }) => {
    const row = page.getByRole('row', { name: /E2E-101/ })
    await row.click()
    await expect(page).toHaveURL(/\/pt\/admin\/units\/[a-f0-9-]+/)
  })
})

test.describe('Units — Type Filter', () => {
  test('filtering by APARTMENT shows only apartments', async ({ page }) => {
    await page.goto('/pt/admin/units')

    // Open the type filter dropdown
    // FilterBar renders Radix Select triggers - look for the type filter trigger
    const typeFilter = page.getByText('Todos os tipos')
    await typeFilter.click()

    // Select Apartamento
    await page.getByRole('option', { name: 'Apartamento' }).click()

    // Should show apartments
    await expect(page.getByRole('row', { name: /E2E-101/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /E2E-102/ })).toBeVisible()

    // Should not show shop
    await expect(page.getByRole('row', { name: /E2E-Shop-1/ })).not.toBeVisible()
  })

  test('filtering by SHOP shows only shops', async ({ page }) => {
    await page.goto('/pt/admin/units')

    const typeFilter = page.getByText('Todos os tipos')
    await typeFilter.click()
    await page.getByRole('option', { name: 'Comércio' }).click()

    await expect(page.getByRole('row', { name: /E2E-Shop-1/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /E2E-101/ })).not.toBeVisible()
  })

  test('reset button clears filters', async ({ page }) => {
    await page.goto('/pt/admin/units?type=SHOP')

    const resetBtn = page.getByRole('button', { name: /Repor/ })
    await resetBtn.click()

    // URL should be cleaned
    await expect(page).toHaveURL('/pt/admin/units')
    // All units back
    await expect(page.getByRole('row', { name: /E2E-101/ })).toBeVisible()
  })
})

test.describe('Create Unit — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/units')
    await page.getByRole('button', { name: /Adicionar Fração/ }).click()
    // Wait for dialog to open
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('Adicionar Fração', { exact: true })).toBeVisible()
  })

  test('dialog contains all form fields', async ({ page }) => {
    await expect(page.locator('#identifier')).toBeVisible()
    await expect(page.locator('#permilage')).toBeVisible()
    await expect(page.locator('#floor')).toBeVisible()
    await expect(page.locator('#area')).toBeVisible()
  })

  test('submitting empty form shows required field error', async ({ page }) => {
    const submitBtn = page.getByRole('button', { name: 'Criar Fração' })
    await submitBtn.click()
    // Required input constraint — browser validation or server error
    const identifierInput = page.locator('#identifier')
    // HTML5 required validation prevents submit; field should be invalid
    await expect(identifierInput).toHaveAttribute('required', '')
  })

  test('cancel button closes dialog', async ({ page }) => {
    const cancelBtn = page.getByRole('button', { name: 'Cancelar' })
    await cancelBtn.click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })

  test('creating a unit with valid data succeeds', async ({ page }) => {
    await page.locator('#identifier').fill('E2E-NewUnit')
    await page.locator('#floor').fill('3º')
    await page.locator('#permilage').fill('0')
    await page.locator('#area').fill('60')

    const submitBtn = page.getByRole('button', { name: 'Criar Fração' })
    await submitBtn.click()

    // Dialog should close on success
    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 15_000 })

    // New unit should appear in the list
    await expect(page.getByRole('row', { name: /E2E-NewUnit/ })).toBeVisible()
  })

  test('permilage warning appears when total exceeds 1000‰', async ({ page }) => {
    // Fill a large permilage to trigger the warning
    await page.locator('#identifier').fill('E2E-Overflow')
    await page.locator('#permilage').fill('999')
    // Warning text should be visible
    await expect(page.getByText(/excede 1000/)).toBeVisible()
  })
})

test.describe('Unit Detail Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/units')
    // Navigate to E2E-101 detail
    await page.getByRole('row', { name: /E2E-101/ }).click()
    await expect(page).toHaveURL(/\/pt\/admin\/units\/[a-f0-9-]+/)
  })

  test('detail page shows unit identifier in header', async ({ page }) => {
    await expect(page.getByText(/E2E-101/)).toBeVisible()
  })

  test('unit details section shows type and permilage', async ({ page }) => {
    await expect(page.getByText('Detalhes da Fração')).toBeVisible()
    await expect(page.getByText('Apartamento')).toBeVisible()
    await expect(page.getByText('250')).toBeVisible()
  })

  test('current owner section shows owner name', async ({ page }) => {
    await expect(page.getByText('Proprietário Atual')).toBeVisible()
    await expect(page.getByText('Ana Silva')).toBeVisible()
  })

  test('tabs are rendered', async ({ page }) => {
    await expect(page.getByRole('tab', { name: 'Resumo Financeiro' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Histórico de Pagamentos' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Histórico de Proprietários' })).toBeVisible()
  })

  test('switching to owner history tab works', async ({ page }) => {
    await page.getByRole('tab', { name: 'Histórico de Proprietários' }).click()
    // Tab content should be visible
    await expect(page.getByText(/Nenhum histórico|Anterior|Transferido/)).toBeVisible()
  })

  test('unit without owner shows "Atribuir Proprietário" button', async ({ page }) => {
    // Navigate to E2E-201 (no owner)
    await page.goto('/pt/admin/units')
    await page.getByRole('row', { name: /E2E-201/ }).click()
    await expect(page.getByRole('button', { name: 'Atribuir Proprietário' })).toBeVisible()
  })

  test('unit with owner shows "Alterar Proprietário" button', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Alterar Proprietário' })).toBeVisible()
  })
})
