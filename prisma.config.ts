import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // DIRECT_URL is the direct connection (port 5432) used by Prisma Migrate.
    // DATABASE_URL (pooled via pgbouncer, port 6543) is used by PrismaClient at runtime.
    url: process.env.DIRECT_URL ?? 'postgresql://postgres:postgres@localhost:5432/condoclaude',
  },
})
