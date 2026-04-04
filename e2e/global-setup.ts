import { execSync } from 'child_process'
import path from 'path'
import fs from 'fs'

/**
 * Global setup — runs once before the entire Playwright test suite.
 *
 * 1. Seeds the database with deterministic E2E test data.
 * 2. Ensures the auth state directory exists (the auth.setup project fills it).
 */
async function globalSetup() {
  console.log('\n[E2E] Running E2E seed...')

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
