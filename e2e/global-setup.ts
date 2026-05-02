import { execSync } from 'child_process'
import path from 'path'
import fs from 'fs'

// Ensure .env.local is loaded before doing anything that needs DB credentials.
// playwright.config.ts also loads this, but global-setup runs as a separate
// Node spawn on some platforms so we load it here as well.
try {
  process.loadEnvFile(path.resolve(__dirname, '../.env.local'))
} catch {
  // File may not exist in CI
}

/**
 * Global setup — runs once before the entire Playwright test suite.
 *
 * 1. Seeds the database with deterministic E2E test data.
 * 2. Ensures the auth state directory exists (the auth.setup project fills it).
 */
async function globalSetup() {
  console.log('\n[E2E] Applying pending migrations...')

  try {
    execSync('npx prisma migrate deploy', {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env },
    })
    console.log('[E2E] Migrations applied.\n')
  } catch (err) {
    console.error('[E2E] Migration failed:', err)
    throw err
  }

  console.log('[E2E] Running E2E seed...')

  try {
    execSync('npx tsx prisma/seed-e2e.ts', {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env },
    })
    console.log('[E2E] Seed complete.\n')
  } catch (err) {
    console.error('[E2E] Seed failed:', err)
    throw err
  }

  // Ensure the auth state directory exists
  const authDir = path.resolve(__dirname, 'fixtures/.auth')
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true })
  }
}

export default globalSetup
