import { test, expect } from '@playwright/test'

/**
 * Authentication tests — Epic 1 (base layouts) + auth flows.
 *
 * These tests intentionally run WITHOUT a saved auth session so they can
 * exercise the sign-in page and redirection behaviour.
 */
test.use({ storageState: { cookies: [], origins: [] } })

test.describe('Authentication', () => {
  test('sign-in page renders correctly', async ({ page }) => {
    await page.goto('/pt/auth/signin')

    // Page title / branding
    await expect(page.getByText('Inicie sessão no CondoGest')).toBeVisible()
    await expect(page.getByText('Enviaremos um link mágico para iniciar sessão')).toBeVisible()

    // Form elements
    const emailLabel = page.getByText('E-mail', { exact: true }).first()
    await expect(emailLabel).toBeVisible()

    const emailInput = page.locator('#email')
    await expect(emailInput).toBeVisible()
    await expect(emailInput).toHaveAttribute('type', 'email')
    await expect(emailInput).toHaveAttribute('required', '')

    const submitButton = page.getByRole('button', { name: 'Enviar link mágico' })
    await expect(submitButton).toBeVisible()
    await expect(submitButton).toBeEnabled()
  })

  test('email field has correct placeholder', async ({ page }) => {
    await page.goto('/pt/auth/signin')
    const emailInput = page.locator('#email')
    await expect(emailInput).toHaveAttribute('placeholder', 'nome@exemplo.com')
  })

  test('unauthenticated access to admin redirects to sign-in', async ({ page }) => {
    await page.goto('/pt/admin/units')
    await expect(page).toHaveURL(/\/pt\/auth\/signin/)
  })

  test('unauthenticated access to fees redirects to sign-in', async ({ page }) => {
    await page.goto('/pt/admin/financial/fees')
    await expect(page).toHaveURL(/\/pt\/auth\/signin/)
  })

  test('root path redirects to sign-in when unauthenticated', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/auth\/signin/)
  })

  test('verify page renders after submitting email', async ({ page }) => {
    await page.goto('/pt/auth/verify')
    await expect(page.getByText('Consulte o seu e-mail')).toBeVisible()
  })

  test('error page renders access denied message', async ({ page }) => {
    await page.goto('/pt/auth/error?error=AccessDenied')
    await expect(page.getByText(/Não tem permissão|Erro de autenticação/)).toBeVisible()
  })
})
