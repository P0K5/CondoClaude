import { test as setup, expect } from '@playwright/test'
import { createHash } from 'crypto'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { STORAGE_STATE } from '../../playwright.config'

export const E2E_ADMIN_EMAIL = 'e2e-admin@condogest.test'

/**
 * Auth setup fixture — logs in as the E2E admin user without magic-link email.
 *
 * Strategy (Auth.js v5 compatible):
 *  1. Compute the SHA-256 hash that Auth.js would store: hash(plainToken + NEXTAUTH_SECRET)
 *  2. Insert a VerificationToken row directly into the DB.
 *  3. Navigate to /api/auth/callback/email with the plain token.
 *  4. Auth.js finds the hashed token, verifies it, creates a JWT session cookie.
 *  5. Save the browser storage state so all other tests reuse it.
 */
setup('authenticate as admin', async ({ page }) => {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set — cannot generate test token')

  const plainToken = `e2e-admin-token-${Date.now()}`
  // Auth.js v5 hashes tokens as: SHA-256(plainToken + secret) → hex
  const hashedToken = createHash('sha256').update(`${plainToken}${secret}`).digest('hex')

  const connectionString = process.env.DATABASE_URL ?? ''
  const adapter = new PrismaPg({ connectionString })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma = new (PrismaClient as any)({ adapter })

  try {
    // Remove any stale token for this identifier first
    await prisma.verificationToken.deleteMany({
      where: { identifier: E2E_ADMIN_EMAIL },
    })
    // Insert fresh token
    await prisma.verificationToken.create({
      data: {
        identifier: E2E_ADMIN_EMAIL,
        token: hashedToken,
        expires: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes
      },
    })
  } finally {
    await prisma.$disconnect()
  }

  // Auth.js reads callbackUrl from the query string; point it at the admin dashboard
  const callbackUrl = encodeURIComponent('/pt/admin')
  await page.goto(
    `/api/auth/callback/email?token=${encodeURIComponent(plainToken)}&email=${encodeURIComponent(E2E_ADMIN_EMAIL)}&callbackUrl=${callbackUrl}`
  )

  // After a successful callback, Auth.js redirects to callbackUrl (/pt/admin)
  await page.waitForURL(/\/pt\/admin/, { timeout: 15_000 })
  await expect(page).toHaveURL(/\/pt\/admin/)

  // Persist the authenticated session to disk
  await page.context().storageState({ path: STORAGE_STATE })
})
