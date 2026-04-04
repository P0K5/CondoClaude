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

  test.fixme('invite owner button is visible', async ({ page }) => {
    // BUG: "Convidar Proprietário" button only exists in the EmptyState component
    // (owners-client.tsx line 157) and even there has a // TODO comment — no
    // onClick handler is wired. There is no button visible when the owners list
    // has data. The InviteOwnerDialog component exists but is not rendered anywhere
    // in the current non-empty state UI. This must be wired up before this test works.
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

// ─── Invite Owner Dialog ─────────────────────────────────────────────────────
// ALL tests below are fixme because InviteOwnerDialog is not reachable in the
// current UI when the owners list has data. The component exists but no button
// opens it outside the EmptyState. Once wired up, remove test.fixme() calls.

test.describe('Invite Owner — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pt/admin/owners')
    // This will fail until a "Convidar" button is added to the non-empty list view
    await page.getByRole('button', { name: 'Convidar Proprietário' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test.fixme('dialog shows correct title', async ({ page }) => {
    await expect(page.getByText('Convidar Proprietário', { exact: true })).toBeVisible()
  })

  test.fixme('dialog contains all required fields', async ({ page }) => {
    await expect(page.locator('#invite-name')).toBeVisible()
    await expect(page.locator('#invite-email')).toBeVisible()
    await expect(page.locator('#invite-phone')).toBeVisible()
    await expect(page.locator('#invite-nif')).toBeVisible()
    await expect(page.locator('#invite-role')).toBeVisible()
  })

  test.fixme('name and email fields are required', async ({ page }) => {
    await expect(page.locator('#invite-name')).toHaveAttribute('required', '')
    await expect(page.locator('#invite-email')).toHaveAttribute('type', 'email')
    await expect(page.locator('#invite-email')).toHaveAttribute('required', '')
  })

  test.fixme('info banner about magic link is visible', async ({ page }) => {
    await expect(
      page.getByText('Um e-mail de convite com um link mágico será enviado')
    ).toBeVisible()
  })

  test.fixme('role selector defaults to Proprietário', async ({ page }) => {
    const roleSelect = page.locator('#invite-role')
    await expect(roleSelect).toBeVisible()
    await expect(page.getByText('Proprietário').first()).toBeVisible()
  })

  test.fixme('cancel button closes dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })

  test.fixme('NIF field has maxLength of 9', async ({ page }) => {
    await expect(page.locator('#invite-nif')).toHaveAttribute('maxlength', '9')
  })

  test.fixme('submitting without required fields does not close dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Enviar Convite' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})
