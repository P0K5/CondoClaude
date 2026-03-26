import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

// DATABASE_URL is the pooled connection (pgbouncer, port 6543) used for queries.
// We defer validation to first use so that `next build` can complete without a
// live database (the env var is only required at runtime).
function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL ?? ''
  const adapter = new PrismaPg({ connectionString })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new (PrismaClient as any)({ adapter })
}

const globalForPrisma = global as unknown as { prisma: unknown }

export const prisma = globalForPrisma.prisma || createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
