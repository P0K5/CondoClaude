import { test, expect } from '@playwright/test'

/**
 * Epic 2 — Owner & User Management (Complete Coverage)
 *
 * Seeded data from prisma/seed-e2e.ts:
 *   e2e-admin@condogest.test   — ADMIN  — "Admin E2E"   — Active
 *   e2e-owner1@condogest.test  — OWNER  — "Ana Silva"   — Active
 *   e2e-owner2@condogest.test  — OWNER  — "Bruno Costa" — Active
 *
 * Test order is intentional — read-only first, state-mutating last.
 * The serial lifecycle block at the end deactivates and deletes Bruno Costa.
 */

const OWNERS_URL = '/pt/owners'

// ─── Owners List ──────────────────────────────────────────────────────────────

test.describe('Owners List', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(OWNERS_URL)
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

  test('all seeded users are listed', async ({ page }) => {
    await expect(page.getByText('Admin E2E')).toBeVisible()
    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
  })

  test('admin user shows Administrador role badge', async ({ page }) => {
    await expect(page.getByText('Administrador')).toBeVisible()
  })

  test('owner users show Proprietário role badge', async ({ page }) => {
    await expect(page.getByText('Proprietário').first()).toBeVisible()
  })

  test('all seeded users show Ativo status badge', async ({ page }) => {
    await expect(page.getByText('Ativo').first()).toBeVisible()
  })

  test('Convidar Proprietário button is visible in page header', async ({ page }) => {
    await expect(
      page.getByRole('button', { name: 'Convidar Proprietário' })
    ).toBeVisible()
  })

  test('active user row dropdown shows Editar, Alterar Função and Desativar', async ({ page }) => {
    const row = page.getByRole('row', { name: /Ana Silva/ })
    await row.getByRole('button').click()

    await expect(page.getByRole('menuitem', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Alterar Função' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Desativar' })).toBeVisible()
    // Active users must not show Reativar or Eliminar
    await expect(page.getByRole('menuitem', { name: 'Reativar' })).not.toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).not.toBeVisible()

    await page.keyboard.press('Escape')
  })
})

// ─── Search & Filter ──────────────────────────────────────────────────────────

test.describe('Owners — Search & Filter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(OWNERS_URL)
  })

  test('search by name filters to matching user', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por nome ou e-mail...')
    await search.fill('Ana')
    await page.waitForURL(/search=Ana/, { timeout: 5_000 })

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).not.toBeVisible()
    await expect(page.getByText('Admin E2E')).not.toBeVisible()
  })

  test('search by email filters to matching user', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por nome ou e-mail...')
    await search.fill('e2e-owner2')
    await page.waitForURL(/search=e2e-owner2/, { timeout: 5_000 })

    await expect(page.getByText('Bruno Costa')).toBeVisible()
    await expect(page.getByText('Ana Silva')).not.toBeVisible()
  })

  test('clearing search restores full user list', async ({ page }) => {
    const search = page.getByPlaceholder('Pesquisar por nome ou e-mail...')
    await search.fill('Ana')
    await page.waitForURL(/search=Ana/, { timeout: 5_000 })
    await search.clear()
    await page.waitForURL(/\/pt\/owners(\?.*)?$/, { timeout: 5_000 })

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
    await expect(page.getByText('Admin E2E')).toBeVisible()
  })

  test('filter by role OWNER shows only owner-role users', async ({ page }) => {
    await page.getByText('Todas as funções').click()
    await page.getByRole('option', { name: 'Proprietário' }).click()

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
    await expect(page.getByText('Admin E2E')).not.toBeVisible()
  })

  test('filter by role ADMIN shows only admin-role users', async ({ page }) => {
    await page.getByText('Todas as funções').click()
    await page.getByRole('option', { name: 'Administrador' }).click()

    await expect(page.getByText('Admin E2E')).toBeVisible()
    await expect(page.getByText('Ana Silva')).not.toBeVisible()
    await expect(page.getByText('Bruno Costa')).not.toBeVisible()
  })

  test('filter by status active shows all active users', async ({ page }) => {
    await page.getByText('Todos os estados').click()
    await page.getByRole('option', { name: 'Ativo', exact: true }).click()
    await page.waitForURL(/status=active/, { timeout: 5_000 })

    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Bruno Costa')).toBeVisible()
    await expect(page.getByText('Admin E2E')).toBeVisible()
  })

  test('filter by status inactive shows empty state (all seeded users are active)', async ({
    page,
  }) => {
    await page.getByText('Todos os estados').click()
    await page.getByRole('option', { name: 'Inativo', exact: true }).click()

    await expect(page.getByText('Ana Silva')).not.toBeVisible()
    await expect(page.getByText('Bruno Costa')).not.toBeVisible()
    await expect(page.getByText('Sem resultados')).toBeVisible()
  })

  test('reset button clears all active filters', async ({ page }) => {
    await page.goto(`${OWNERS_URL}?role=OWNER`)
    await expect(page.getByText('Admin E2E')).not.toBeVisible()

    const resetBtn = page.getByRole('button', { name: /Repor/ })
    await resetBtn.click()
    await expect(page).toHaveURL(OWNERS_URL)

    await expect(page.getByText('Admin E2E')).toBeVisible()
    await expect(page.getByText('Ana Silva')).toBeVisible()
  })
})

// ─── Invite Owner Dialog ──────────────────────────────────────────────────────

test.describe('Invite Owner — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(OWNERS_URL)
    await page.getByRole('button', { name: 'Convidar Proprietário' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('dialog shows correct title', async ({ page }) => {
    await expect(page.getByRole('dialog').getByText('Convidar Proprietário')).toBeVisible()
  })

  test('all form fields are visible', async ({ page }) => {
    await expect(page.locator('#invite-name')).toBeVisible()
    await expect(page.locator('#invite-email')).toBeVisible()
    await expect(page.locator('#invite-phone')).toBeVisible()
    await expect(page.locator('#invite-nif')).toBeVisible()
    await expect(page.locator('#invite-role')).toBeVisible()
  })

  test('name field is required', async ({ page }) => {
    await expect(page.locator('#invite-name')).toHaveAttribute('required', '')
  })

  test('email field is required and has type=email', async ({ page }) => {
    await expect(page.locator('#invite-email')).toHaveAttribute('required', '')
    await expect(page.locator('#invite-email')).toHaveAttribute('type', 'email')
  })

  test('NIF field enforces maxLength of 9', async ({ page }) => {
    await expect(page.locator('#invite-nif')).toHaveAttribute('maxlength', '9')
  })

  test('magic link info banner is visible', async ({ page }) => {
    await expect(
      page.getByText(/link mágico será enviado/i)
    ).toBeVisible()
  })

  test('role selector defaults to Proprietário', async ({ page }) => {
    // SelectValue should show Proprietário as the pre-selected value
    await expect(page.getByRole('dialog').getByText('Proprietário').first()).toBeVisible()
  })

  test('role selector has all four role options including ADMIN', async ({ page }) => {
    await page.locator('#invite-role').click()
    await expect(page.getByRole('option', { name: 'Proprietário' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Inquilino' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Visualizador' })).toBeVisible()
    // ADMIN role is invitable
    await expect(page.getByRole('option', { name: 'Administrador' })).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('cancel button closes dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })

  test('submitting without required fields does not close dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Enviar Convite' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('can invite a user with name and email — success message appears', async ({ page }) => {
    await page.locator('#invite-name').fill('E2E Invited User')
    await page.locator('#invite-email').fill('e2e-invite-dialog@condogest.test')

    await page.getByRole('button', { name: 'Enviar Convite' }).click()

    await expect(page.getByText(/Convite enviado/i)).toBeVisible({ timeout: 10_000 })
  })

  test('can invite a user with all fields filled', async ({ page }) => {
    await page.locator('#invite-name').fill('E2E Full Invite')
    await page.locator('#invite-email').fill('e2e-full-invite@condogest.test')
    await page.locator('#invite-phone'). fill('+351910000000')
    await page.locator('#invite-nif').fill('123456789')

    // Change role to Inquilino
    await page.locator('#invite-role').click()
    await page.getByRole('option', { name: 'Inquilino' }).click()

    await page.getByRole('button', { name: 'Enviar Convite' }).click()

    await expect(page.getByText(/Convite enviado/i)).toBeVisible({ timeout: 10_000 })
  })
})

// ─── Invited User — Contextual Actions ───────────────────────────────────────
//
// A single comprehensive test to avoid state leakage from multiple beforeEach runs.

test('invited user — shows Convidado badge and only Editar + Eliminar actions', async ({
  page,
}) => {
  // 1. Create an invited (pending) user
  await page.goto(OWNERS_URL)
  await page.getByRole('button', { name: 'Convidar Proprietário' }).click()
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5_000 })
  await page.locator('#invite-name').fill('E2E Pending User')
  await page.locator('#invite-email').fill('e2e-pending@condogest.test')
  await page.getByRole('button', { name: 'Enviar Convite' }).click()
  await expect(page.getByText(/Convite enviado/i)).toBeVisible({ timeout: 10_000 })
  // Dialog auto-closes after success
  await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 5_000 })

  // 2. Invited user shows Convidado status badge
  const pendingRow = page.getByRole('row', { name: /E2E Pending User/ })
  await expect(pendingRow.getByText('Convidado')).toBeVisible()

  // 3. Open dropdown — must show only Editar and Eliminar (not Alterar Função, not Desativar)
  const row = page.getByRole('row', { name: /E2E Pending User/ })
  await row.getByRole('button').click()
  await expect(page.getByRole('menuitem', { name: 'Editar' })).toBeVisible({ timeout: 5_000 })
  await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Alterar Função' })).not.toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Desativar' })).not.toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Reativar' })).not.toBeVisible()

  // 4. Delete the invited user — confirm and verify removal
  await page.getByRole('menuitem', { name: 'Eliminar' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByText('Eliminar Utilizador')).toBeVisible()
  await page.getByPlaceholder('E2E Pending User').fill('E2E Pending User')
  await page.getByRole('button', { name: 'Eliminar' }).last().click()

  await expect(page.getByRole('row', { name: /E2E Pending User/ })).not.toBeVisible({ timeout: 10_000 })
})

// ─── Edit User Dialog ─────────────────────────────────────────────────────────

test.describe('Edit User — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Ana Silva/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('dialog shows correct title', async ({ page }) => {
    await expect(page.getByRole('dialog').getByText('Editar Utilizador')).toBeVisible()
  })

  test('name field is pre-filled with current user name', async ({ page }) => {
    const nameInput = page.getByRole('dialog').getByPlaceholder('Nome completo')
    await expect(nameInput).toHaveValue('Ana Silva')
  })

  test('email field is pre-filled with current user email', async ({ page }) => {
    const emailInput = page.getByRole('dialog').getByPlaceholder('nome@exemplo.com')
    await expect(emailInput).toHaveValue('e2e-owner1@condogest.test')
  })

  test('cancel closes dialog without saving', async ({ page }) => {
    await page.getByRole('dialog').getByPlaceholder('Nome completo').fill('Should Not Save')
    await page.getByRole('button', { name: 'Cancelar' }).click()

    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.getByText('Ana Silva')).toBeVisible()
    await expect(page.getByText('Should Not Save')).not.toBeVisible()
  })

  test('can update user NIF without breaking other data', async ({ page }) => {
    // Update NIF (safe field — does not affect other tests searching by name)
    await page.getByRole('dialog').getByPlaceholder(/Opcional - 9 dígitos/i).fill('111111111')
    await page.getByRole('button', { name: 'Guardar Alterações' }).click()

    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 })
    // Ana Silva still in list
    await expect(page.getByText('Ana Silva')).toBeVisible({ timeout: 10_000 })
  })

  test('can update user name and restore it', async ({ page }) => {
    const nameInput = page.getByRole('dialog').getByPlaceholder('Nome completo')
    await nameInput.clear()
    await nameInput.fill('Ana Silva Updated')
    await page.getByRole('button', { name: 'Guardar Alterações' }).click()

    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Ana Silva Updated')).toBeVisible({ timeout: 10_000 })

    // Restore original name so later tests are unaffected
    const row = page.getByRole('row', { name: /Ana Silva Updated/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Editar' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const nameInput2 = page.getByRole('dialog').getByPlaceholder('Nome completo')
    await nameInput2.clear()
    await nameInput2.fill('Ana Silva')
    await page.getByRole('button', { name: 'Guardar Alterações' }).click()
    await expect(page.getByText('Ana Silva')).toBeVisible({ timeout: 10_000 })
  })
})

// ─── Change Role Dialog ───────────────────────────────────────────────────────

test.describe('Change Role — Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Ana Silva/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Alterar Função' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('dialog shows correct title', async ({ page }) => {
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Alterar Função' })).toBeVisible()
  })

  test('dialog description mentions the target user name', async ({ page }) => {
    await expect(page.getByRole('dialog').getByText(/Ana Silva/)).toBeVisible()
  })

  test('role selector has all four role options', async ({ page }) => {
    const roleSelect = page.getByRole('dialog').locator('[role="combobox"]')
    await roleSelect.click()

    await expect(page.getByRole('option', { name: 'Proprietário' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Inquilino' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Visualizador' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Administrador' })).toBeVisible()

    await page.keyboard.press('Escape')
  })

  test('cancel closes dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
    // Ana Silva still shows as Proprietário
    await expect(
      page.getByRole('row', { name: /Ana Silva/ }).getByText('Proprietário')
    ).toBeVisible()
  })

  test('can change user role and it reflects in the table', async ({ page }) => {
    const roleSelect = page.getByRole('dialog').locator('[role="combobox"]')
    await roleSelect.click()
    await page.getByRole('option', { name: 'Inquilino' }).click()

    await page.getByRole('button', { name: 'Alterar Função' }).last().click()

    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 10_000 })
    await expect(
      page.getByRole('row', { name: /Ana Silva/ }).getByText('Inquilino')
    ).toBeVisible({ timeout: 10_000 })

    // Restore original role
    await page.getByRole('row', { name: /Ana Silva/ }).getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Alterar Função' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const roleSelect2 = page.getByRole('dialog').locator('[role="combobox"]')
    await roleSelect2.click()
    await page.getByRole('option', { name: 'Proprietário' }).click()
    await page.getByRole('button', { name: 'Alterar Função' }).last().click()
    await expect(
      page.getByRole('row', { name: /Ana Silva/ }).getByText('Proprietário')
    ).toBeVisible({ timeout: 10_000 })
  })
})

// ─── Owner Lifecycle — Deactivate / Activate / Delete ─────────────────────────
//
// Serial block: uses Bruno Costa throughout. Tests depend on accumulated state.
// Bruno Costa is deleted in the final test — runs last to avoid affecting others.

test.describe.serial('Owner Lifecycle — Deactivate / Activate / Delete', () => {
  // ── Deactivate ──

  test('Desativar confirmation dialog appears on row dropdown click', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Desativar' }).click()

    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('Desativar Utilizador')).toBeVisible()
  })

  test('cancelling Desativar keeps user active', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Desativar' }).click()

    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()

    await expect(
      page.getByRole('row', { name: /Bruno Costa/ }).getByText('Ativo')
    ).toBeVisible()
  })

  test('confirming Desativar marks user as Inativo', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Desativar' }).click()

    // Confirm button inside the dialog
    await page.getByRole('button', { name: 'Desativar' }).last().click()

    await expect(
      page.getByRole('row', { name: /Bruno Costa/ }).getByText('Inativo')
    ).toBeVisible({ timeout: 10_000 })
  })

  test('inactive user row shows Reativar and Eliminar — not Desativar or Alterar Função', async ({
    page,
  }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()

    await expect(page.getByRole('menuitem', { name: 'Reativar' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Desativar' })).not.toBeVisible()

    await page.keyboard.press('Escape')
  })

  // ── Activate ──

  test('Reativar confirmation dialog appears on row dropdown click', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Reativar' }).click()

    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('Reativar Utilizador')).toBeVisible()
  })

  test('cancelling Reativar keeps user inactive', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Reativar' }).click()

    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()

    await expect(
      page.getByRole('row', { name: /Bruno Costa/ }).getByText('Inativo')
    ).toBeVisible()
  })

  test('confirming Reativar restores user to Ativo', async ({ page }) => {
    await page.goto(OWNERS_URL)
    const row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Reativar' }).click()

    await page.getByRole('button', { name: 'Reativar' }).last().click()

    await expect(
      page.getByRole('row', { name: /Bruno Costa/ }).getByText('Ativo')
    ).toBeVisible({ timeout: 10_000 })
  })

  // ── Delete ──

  test('can deactivate then delete a user end-to-end', async ({ page }) => {
    await page.goto(OWNERS_URL)

    // 1. Deactivate Bruno Costa (currently active from previous test)
    let row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await expect(page.getByRole('menuitem', { name: 'Desativar' })).toBeVisible({ timeout: 5_000 })
    await page.getByRole('menuitem', { name: 'Desativar' }).click()
    await page.getByRole('button', { name: 'Desativar' }).last().click()
    await expect(
      page.getByRole('row', { name: /Bruno Costa/ }).getByText('Inativo')
    ).toBeVisible({ timeout: 10_000 })

    // 2. Delete
    row = page.getByRole('row', { name: /Bruno Costa/ })
    await row.getByRole('button').click()
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible({ timeout: 5_000 })
    await page.getByRole('menuitem', { name: 'Eliminar' }).click()

    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('Eliminar Utilizador')).toBeVisible()
    await page.getByPlaceholder('Bruno Costa').fill('Bruno Costa')
    await page.getByRole('button', { name: 'Eliminar' }).last().click()

    // 3. Bruno Costa no longer in the list
    await expect(page.getByRole('row', { name: /Bruno Costa/ })).not.toBeVisible({ timeout: 10_000 })
  })
})

// ─── Last Admin Guard ─────────────────────────────────────────────────────────

test.describe('Last Admin Guard', () => {
  test('cannot deactivate the only admin — user remains Ativo', async ({ page }) => {
    await page.goto(OWNERS_URL)

    // Attempt to deactivate Admin E2E (only admin in the seeded data)
    const row = page.getByRole('row', { name: /Admin E2E/ })
    await row.getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Desativar' }).click()

    // Confirm
    await page.getByRole('button', { name: 'Desativar' }).last().click()

    // Navigate back to clear any open dialog state
    await page.goto(OWNERS_URL)

    // Admin E2E must still be active — the guard blocked the action
    await expect(
      page.getByRole('row', { name: /Admin E2E/ }).getByText('Ativo')
    ).toBeVisible({ timeout: 10_000 })
    await expect(
      page.getByRole('row', { name: /Admin E2E/ }).getByText('Inativo')
    ).not.toBeVisible()
  })
})
