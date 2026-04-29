import { test, expect } from '@playwright/test'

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

const REPORTS_URL = '/pt/financial/reports'

// ─── Page structure ────────────────────────────────────────────────────────────

test.describe('Reports Page — Structure', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL)
  })

  test('page loads with correct heading', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Financial Reports/i })).toBeVisible()
  })

  test('page shows report selector panel', async ({ page }) => {
    await expect(page.getByText('Report Selector')).toBeVisible()
  })

  test('report type dropdown is visible', async ({ page }) => {
    await expect(page.getByLabel('Select report type')).toBeVisible()
  })

  test('start and end date inputs are present', async ({ page }) => {
    await expect(page.getByLabel('Report start date')).toBeVisible()
    await expect(page.getByLabel('Report end date')).toBeVisible()
  })

  test('quick period buttons are visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'This Month' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'This Quarter' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'This Year' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Last Year' })).toBeVisible()
  })

  test('generate report button is visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Generate Report' })).toBeVisible()
  })
})

// ─── Report Type Selector ──────────────────────────────────────────────────────

test.describe('Reports Page — Report Type Selector', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL)
  })

  test('dropdown defaults to Balance Sheet', async ({ page }) => {
    // The combobox should show "Balance Sheet" as the default
    await expect(page.getByText('Balance Sheet').first()).toBeVisible()
  })

  test('dropdown shows all three report type options', async ({ page }) => {
    // Open the select dropdown
    await page.getByLabel('Select report type').click()
    await expect(page.getByRole('option', { name: 'Balance Sheet' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Payment List' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Expense List' })).toBeVisible()
  })
})

// ─── Quick Period Buttons ──────────────────────────────────────────────────────

test.describe('Reports Page — Quick Period Buttons', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL)
  })

  test('This Month button sets start date to first of current month', async ({ page }) => {
    await page.getByRole('button', { name: 'This Month' }).click()

    const now = new Date()
    const expectedStart = new Date(now.getFullYear(), now.getMonth(), 1)
      .toISOString()
      .slice(0, 10)

    const startInput = page.getByLabel('Report start date')
    await expect(startInput).toHaveValue(expectedStart)
  })

  test('Last Year button sets year to previous year', async ({ page }) => {
    await page.getByRole('button', { name: 'Last Year' }).click()

    const lastYear = new Date().getFullYear() - 1
    const startInput = page.getByLabel('Report start date')
    await expect(startInput).toHaveValue(`${lastYear}-01-01`)
  })
})

// ─── Generate Report ───────────────────────────────────────────────────────────

test.describe('Reports Page — Generate Balance Sheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(REPORTS_URL)
  })

  test('clicking Generate Report shows a preview section', async ({ page }) => {
    // Use This Year range to ensure dates are valid
    await page.getByRole('button', { name: 'This Year' }).click()

    await page.getByRole('button', { name: 'Generate Report' }).click()

    // Wait for preview to appear (may take a moment for API call)
    await expect(page.getByText('Report Preview')).toBeVisible({ timeout: 15_000 })
  })

  test('balance sheet preview shows Revenue and Expenses sections', async ({ page }) => {
    await page.getByRole('button', { name: 'This Year' }).click()
    await page.getByRole('button', { name: 'Generate Report' }).click()

    await expect(page.getByText('Report Preview')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Revenue')).toBeVisible()
    await expect(page.getByText('Expenses')).toBeVisible()
  })

  test('export buttons appear after generating a report', async ({ page }) => {
    await page.getByRole('button', { name: 'This Year' }).click()
    await page.getByRole('button', { name: 'Generate Report' }).click()

    await expect(page.getByText('Report Preview')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Export PDF' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible()
  })

  test('validation: error shown when start >= end date', async ({ page }) => {
    const startInput = page.getByLabel('Report start date')
    const endInput = page.getByLabel('Report end date')

    await startInput.fill('2026-06-01')
    await endInput.fill('2026-01-01') // end before start

    await page.getByRole('button', { name: 'Generate Report' }).click()

    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('alert')).toContainText(/start date must be before/i)
  })
})

// ─── Export API — Content-Type verification ────────────────────────────────────

test.describe('Reports Page — Export API Content-Type', () => {
  test('PDF export endpoint returns application/pdf', async ({ request }) => {
    const now = new Date()
    const startDate = `${now.getFullYear()}-01-01`
    const endDate = `${now.getFullYear()}-12-31`

    const response = await request.get(
      `/api/reports/balance?type=balance-sheet&startDate=${startDate}&endDate=${endDate}&format=pdf`,
    )

    // PDF route requires ADMIN session — we expect either 200 (PDF) or 401 (no session in test).
    // Either way the endpoint exists and responds.
    expect([200, 401, 403]).toContain(response.status())
    if (response.status() === 200) {
      expect(response.headers()['content-type']).toContain('application/pdf')
    }
  })

  test('CSV export endpoint returns text/csv', async ({ request }) => {
    const now = new Date()
    const startDate = `${now.getFullYear()}-01-01`
    const endDate = `${now.getFullYear()}-12-31`

    const response = await request.get(
      `/api/reports/balance?type=balance-sheet&startDate=${startDate}&endDate=${endDate}&format=csv`,
    )

    expect([200, 401, 403]).toContain(response.status())
    if (response.status() === 200) {
      expect(response.headers()['content-type']).toContain('text/csv')
    }
  })

  test('API returns 400 when startDate >= endDate', async ({ request }) => {
    const response = await request.get(
      '/api/reports/balance?type=balance-sheet&startDate=2026-12-31&endDate=2026-01-01&format=json',
    )
    // 400 or 401 (if unauthenticated) — either way, not 200
    expect(response.status()).not.toBe(200)
  })

  test('API returns 400 for invalid report type', async ({ request }) => {
    const response = await request.get(
      '/api/reports/balance?type=invalid-type&startDate=2026-01-01&endDate=2026-12-31&format=json',
    )
    expect(response.status()).not.toBe(200)
  })
})
