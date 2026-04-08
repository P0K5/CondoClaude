import { test as setup, expect } from '@playwright/test'
import path from 'path'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { encode } from 'next-auth/jwt'
import { STORAGE_STATE } from '../../playwright.config'

// Workers inherit env from the main process (playwright.config.ts loads .env.local),
// but load it here too in case this file is executed in isolation.
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env.local'))
} catch {
  // Fine in CI
}

export const E2E_ADMIN_EMAIL = 'e2e-admin@condogest.test'

/**
 * Auth setup fixture — creates a signed session JWT and injects it directly as
 * a cookie, bypassing the magic-link email flow entirely.
 *
 * Strategy (Auth.js v5 / JWT session):
 *  1. Fetch the seeded admin user from the DB to get id/role/locale/condominiumId.
 *  2. Encode an Auth.js JWT (A256CBC-HS512) using the same secret + cookie-name
 *     salt that the running app uses.
 *  3. Set the cookie directly on the browser context.
 *  4. Navigate to /pt/admin to confirm the session is accepted.
 *  5. Save the browser storage state so all other tests can reuse it.
 */
setup('authenticate as admin', async ({ page }) => {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set — cannot generate session token')

  // ── Look up the seeded admin user ─────────────────────────────────────────
  const connectionString = process.env.DATABASE_URL ?? ''
  const adapter = new PrismaPg({ connectionString })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma = new (PrismaClient as any)({ adapter })

  let adminUser: {
    id: string
    name: string | null
    role: string
    locale: string
    condominiumId: string | null
  } | null = null

  try {
    adminUser = await prisma.user.findUnique({
      where: { email: E2E_ADMIN_EMAIL },
      select: { id: true, name: true, role: true, locale: true, condominiumId: true },
    })
  } finally {
    await prisma.$disconnect()
  }

  if (!adminUser) {
    throw new Error(
      `Admin user ${E2E_ADMIN_EMAIL} not found in DB — did the E2E seed run successfully?`
    )
  }

  // ── Build the Auth.js session JWT ─────────────────────────────────────────
  // Auth.js uses the cookie name as the HKDF salt for the encryption key.
  // For http:// (localhost), useSecureCookies = false → cookie name = 'authjs.session-token'.
  const cookieName = 'authjs.session-token'

  const sessionToken = await encode({
    token: {
      email: E2E_ADMIN_EMAIL,
      name: adminUser.name ?? undefined,
      // Custom claims read by the jwt/session callbacks in lib/auth.ts
      userId: adminUser.id,
      role: adminUser.role,
      locale: adminUser.locale,
      condominiumId: adminUser.condominiumId ?? undefined,
    },
    secret,
    salt: cookieName,
    maxAge: 30 * 24 * 60 * 60, // 30 days — same default as Auth.js
  })

  // ── Inject the cookie into the browser context ────────────────────────────
  await page.context().addCookies([
    {
      name: cookieName,
      value: sessionToken,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false, // http://localhost
      sameSite: 'Lax',
    },
  ])

  // ── Verify the session is accepted ────────────────────────────────────────
  await page.goto('/pt/admin')
  await page.waitForURL(/\/pt\/admin/, { timeout: 15_000 })
  await expect(page).toHaveURL(/\/pt\/admin/)

  // ── Persist the authenticated session to disk ─────────────────────────────
  await page.context().storageState({ path: STORAGE_STATE })
})
