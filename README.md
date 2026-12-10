# CondoGest (CondoClaude)

Condominium management software built entirely with Claude Code — an AI-driven multi-agent development experiment.

## About

CondoGest is a web-based platform for autonomous condominium administration under Portuguese horizontal property regime. It replaces dependency on external management companies by providing administrators and unit owners with a centralized portal for financial management, communication, and documentation.

**This project is being developed entirely by a team of AI agents orchestrated through Claude Code**, using the shared [agent-team](https://github.com/P0K5/agent-team) plugin. Project-specific team settings: [`.claude/team-profile.md`](.claude/team-profile.md).

## Tech Stack

| Layer                | Technology                          |
| -------------------- | ----------------------------------- |
| Framework            | Next.js 16 (App Router)             |
| Language             | TypeScript                          |
| Styling              | Tailwind CSS v4 + shadcn/ui         |
| Database             | PostgreSQL (Supabase)               |
| ORM                  | Prisma 7                            |
| Authentication       | Auth.js (NextAuth v5) — magic links |
| Email                | Resend + React Email                |
| Internationalization | next-intl (PT/EN)                   |
| Validation           | Zod                                 |
| Testing              | Playwright (E2E)                    |
| Hosting              | Vercel + Supabase                   |

## Implemented Features

- **Unit management** — create and manage condominium units, assign owners, track ownership history
- **Owner management** — invite owners via magic link, manage profiles and unit assignments
- **Fee management** — define ordinary and extraordinary quotas, generate per-unit charges, penalty & adjustment sections
- **Budget management** — annual budgets with distribution by permilage or equal split, mid-year revision wizard, draft/activation flow
- **Payment registration** — register payments against charges, generate numbered PDF receipts, send receipt emails
- **Expense management** — record and categorize condominium expenses with attachments
- **Financial dashboard** — admin dashboard with KPIs, balance sheets, reserve fund tracking, revenue/expense charts
- **Financial reports** — PDF and CSV export of financial data for auditing and record-keeping
- **Audit logging** — full audit trail for all financial operations
- **Internationalization** — full Portuguese (PT) and English (EN) support

## Planned / In Progress

- **Announcement board** — post and manage announcements to owners
- **Ticket system** — owners report issues; admins manage resolution
- **Owner portal** — personal financial view, receipt downloads, issue reporting, payment history

## Recent Developments (Latest Epics)

### Epic 6: Design & Accessibility Polish (Completed)

- Post-merge fixes for i18n (internationalization) consistency
- Accessibility improvements across admin portal
- Component refinements for better UX

### Epic 5: Expense Management (Completed)

- Record and categorize condominium expenses
- Attach supporting documentation to expenses
- Full audit trail for expense entries
- Integration with budget tracking

### Epics 4.1 & 4.2: Financial Dashboard & Budget Enhancements (Completed)

- Admin financial dashboard with KPIs and analytics
- Budget detail page with activation flow
- Mid-year budget revision wizard
- Reserve fund calculations and tracking
- Financial reports with PDF/CSV export
- Fee management enhancements (Kind column, penalty & adjustment sections)
- Credit balance tracking on units

---

## Project Structure

```
/app                  # Pages and layouts (App Router)
  /[locale]           # i18n routes (pt/en)
    /(admin)          # Admin portal
    /(portal)         # Unit owner portal
  /api                # API routes (auth, receipts, cron, health)
/components           # Reusable React components
/lib                  # Utilities, configs, helpers
/services             # Business logic (financial, email, PDF, user)
/prisma               # Schema, migrations, seed data
/messages             # Translation files (pt.json, en.json)
/emails               # Email templates (React Email)
/types                # TypeScript types and interfaces
/e2e                  # Playwright end-to-end tests
/docs                 # Technical specification and design specs
```

## Documentation

- [Technical Specification](docs/specification.md) — full project spec including data model, API design, and roadmap
- [Team profile](.claude/team-profile.md) — CondoGest settings for the agent-team plugin
- [CLAUDE.md](CLAUDE.md) — project context for Claude Code

## Development

### Prerequisites

- **Node.js 18+** — required for Next.js 16
- **npm** or **yarn** — package manager
- **PostgreSQL 15+** — either locally via Docker or via Supabase

### Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env.local
# Edit .env.local with your configuration (see sections below)

# 3. Set up the database
npm run db:setup

# 4. Start the development server
npm run dev
```

The app will be available at `http://localhost:3000`.

### Database Setup

Choose one option:

#### Option A: Local PostgreSQL with Docker (Recommended for Development)

```bash
# Start a local PostgreSQL container
docker run --name condogeste-postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=condogeste_dev \
  -p 5432:5432 \
  -d postgres:15

# Update .env.local
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/condogeste_dev"
DIRECT_URL="postgresql://postgres:postgres@localhost:5432/condogeste_dev"

# Run migrations
npx prisma migrate dev
```

#### Option B: Supabase (Production-like Setup)

```bash
# Create a Supabase project at https://supabase.com
# Copy the connection strings from Project Settings > Database

# Update .env.local with your Supabase credentials
DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres"

# Run migrations
npx prisma migrate dev
```

### Environment Variables

Key variables in `.env.local`:

- `DATABASE_URL` — PostgreSQL connection string (with pgbouncer for Supabase)
- `DIRECT_URL` — Direct PostgreSQL connection (required for Prisma migrations)
- `NEXTAUTH_SECRET` — Generate with `openssl rand -base64 32`
- `NEXTAUTH_URL` — `http://localhost:3000` for development
- `RESEND_API_KEY` — Email service (get from [Resend](https://resend.com))
- `E2E_TESTING` — Set to `"true"` to enable test auth bypass
- `E2E_SECRET` — Random secret for E2E tests, generate with `openssl rand -base64 32`

### Running E2E Tests

```bash
# 1. Ensure the dev server is running
npm run dev

# 2. In another terminal, run tests
npm run test:e2e

# Interactive UI for debugging (best for development)
npm run test:e2e:ui

# Headed mode (shows browser automation)
npm run test:e2e:headed

# Debug mode with step-through inspector
npm run test:e2e:debug
```

**Note:** E2E tests automatically seed test data (users, units, fees, budgets, etc.) and require `E2E_TESTING=true` in `.env.local`.

### Database Utilities

```bash
# Reset database (development only)
npx prisma migrate reset

# Seed initial data
npx prisma db seed

# View database in Prisma Studio
npx prisma studio
```

### Common Tasks

```bash
# Type-check the project
npm run type-check

# Build for production
npm run build

# Format code with Prettier
npm run format

# Lint with ESLint
npm run lint
```

## License

Private — internal use only.
