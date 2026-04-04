import { test, expect } from '@playwright/test'

/**
 * Epic 2 — Owner & User Management
 *
 * Relies on seeded data:
 *   e2e-admin@condogest.test   — ADMIN  — "Admin E2E"
 *   e2e-owner1@condogest.test  — OWNER  — "Ana Silva"
 *   e2e-owner2@condogest.test  — OWNER  — "Bruno Costa"
 */

test.describe('Owners List', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/owners')
  })

  test('page loads with owners table', async ({ page }) => {
    await expect(page.getByRole('table')).toBeVisible()
  })

  test('table has correct column headers', async ({ page }) => {
    const table = page.getByRole('table')
    await expect(table.getByText('Nome')).toBeVisible()
    await expect(table.getByText('E-mail')).toBeVisible()
    await expect(table.getByText('Função')).toBeVisible()
    await expect(table.getByText('Frações')).toBeVisible()
    await expect(table.getByText('Estado')).toBeVisible()
  })

  test('seeded owners are listed', async ({ page }) => {
    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
  })

  test('admin user is listed with correct role badge', async ({ page }) => {
    await expect(page.getByText('Admin E2E')).toBeVisible()
    await expect(page.getByText('Administrador')).toBeVisible()
  })

  test('owner role badges are shown', async ({ page }) => {
    const ownerBadges = page.getByText('Proprietário')
    await expect(ownerBadges.first()).toBeVisible()
  })

  test('invite owner button is visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Convidar Proprietário' })).toBeVisible()
  })
})

test.describe('Owners — Search & Filter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/owners')
  })

  test('search by name filters results', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por nome ou e-mail...')
    await search.fill('Ana')

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).not.toBeVisible()
  })

  test('search by email filters results', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por nome ou e-mail...')
    await search.fill('e2e-owner2')

    await expect(page.getByText('Bruno Costa')).toBeVisible()
    await expect(page.getByText('Ana Silva')).not.toBeVisible()
  })

  test('filter by role OWNER shows only owners', async ({ page }) => {
    const roleFilter = page.getByText('Todas as funções')
    await roleFilter.click()
    await page.getByRole('option', { name: 'Proprietário' }).click()

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
    // Admin should not show
    await expect(page.getByText('Admin E2E')).not.toBeVisible()
  })

  test('filter by role ADMIN shows only admins', async ({ page }) => {
    const roleFilter = page.getByText('Todas as funções')
    await roleFilter.click()
    await page.getByRole('option', { name: 'Administrador' }).click()

    await expect(page.getByText('Admin E2E')).toBeVisible()
    await expect(page.getByText('Ana Silva')).not.toBeVisible()
  })

  test('reset button clears filters', async ({ page }) => {
    await page.goto('/pt/admin/owners?role=OWNER')
    const resetBtn = page.getByRole('button', { name: /Repor/ })
    await resetBtn.click()
    await expect(page).toHaveURL('/pt/admin/owners')
    await expect(page.getByText('Admin E2E')).toBeVisible()
  })
})

test.describe('Invite Owner — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/owners')
    await page.getByRole('button', { name: 'Convidar Proprietário' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('dialog shows correct title', async ({ page }) => {
    await expect(page.getByText('Convidar Proprietário', { exact: true })).toBeVisible()
  })

  test('dialog contains all required fields', async ({ page }) => {
    await expect(page.locator('#invite-name')).toBeVisible()
    await expect(page.locator('#invite-email')).toBeVisible()
    await expect(page.locator('#invite-phone')).toBeVisible()
    await expect(page.locator('#invite-nif')).toBeVisible()
    await expect(page.locator('#invite-role')).toBeVisible()
  })

  test('name and email fields are required', async ({ page }) => {
    await expect(page.locator('#invite-name')).toHaveAttribute('required', '')
    await expect(page.locator('#invite-email')).toHaveAttribute('type', 'email')
    await expect(page.locator('#invite-email')).toHaveAttribute('required', '')
  })

  test('info banner about magic link is visible', async ({ page }) => {
    await expect(
      page.getByText('Um e-mail de convite com um link mágico será enviado')
    ).toBeVisible()
  })

  test('role selector defaults to Proprietário', async ({ page }) => {
    // The default role is OWNER
    const roleSelect = page.locator('#invite-role')
    await expect(roleSelect).toBeVisible()
    // The displayed value should be "Proprietário"
    await expect(page.getByText('Proprietário').first()).toBeVisible()
  })

  test('cancel button closes dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })

  test('NIF field has maxLength of 9', async ({ page }) => {
    await expect(page.locator('#invite-nif')).toHaveAttribute('maxlength', '9')
  })

  test('submitting without required fields does not close dialog', async ({ page }) => {
    // Click submit without filling anything
    await page.getByRole('button', { name: 'Enviar Convite' }).click()
    // Dialog should remain open (HTML5 required validation)
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})
