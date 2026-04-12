# CONDOGEST

## Condominium Management Software

**Technical Description Document**

| | |
|---|---|
| **Version** | 1.0 |
| **Date** | March 2026 |
| **Status** | Draft |
| **Confidentiality** | Internal |
| **Platform** | Web Application |
| **Stack** | Next.js + PostgreSQL |

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technical Architecture](#2-technical-architecture)
3. [Data Model](#3-data-model)
4. [Functional Modules — V1](#4-functional-modules--v1)
5. [User Roles and Portal](#5-user-roles-and-portal)
6. [API Design](#6-api-design)
7. [Development Roadmap](#7-development-roadmap)
8. [Infrastructure and Costs](#8-infrastructure-and-costs)
9. [Security and GDPR](#9-security-and-gdpr)
10. [Glossary](#10-glossary)

---

## 1. Project Overview

### 1.1 Context and Motivation

CondoGest is a web-based condominium management platform designed to enable the autonomous administration of buildings under horizontal property regime, eliminating the dependency on external management companies. The platform provides administrators and unit owners with a centralized portal for financial management, communication, and documentation.

The system is initially designed as single-tenant (one condominium), with an architecture prepared for future evolution to multi-tenant, allowing its use by multiple condominiums independently.

### 1.2 Main Objectives

- Complete financial management: fees, receipts, balance sheets, expenses, and reserve fund
- Integrated communication: automated emails, announcements, and issue tracking system
- Unit owner portal: individual access to receipts, outstanding balances, and documentation
- PDF document generation: receipts, balance sheets, and reports
- Bilingual interface: Portuguese and English
- Extensible architecture for future features (general meetings, automated payments, mobile app)

### 1.3 Legal Framework

> **📋 Note on Invoicing and Certification**
>
> In Portugal, condominiums are not required to issue invoices certified by the Tax Authority (AT). The legal practice is the issuance of condominium fee receipts, which are not reported to the E-Fatura system. CondoGest issues internal payment receipts, not tax invoices, and therefore does not require software certification by the Tax Authority.

Relevant legal references: Portuguese Civil Code (articles 1420 to 1438-A), Decree-Law No. 268/94 (horizontal property regulation), and Law No. 8/2022 (horizontal property regime).

---

## 2. Technical Architecture

### 2.1 Technology Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| Frontend | Next.js 14+ (App Router) | Server Components, SSR, integrated API routes |
| UI Components | Tailwind CSS + shadcn/ui | Consistent design system, accessible components |
| Backend/API | Next.js API Routes + Server Actions | Unified full-stack, end-to-end typing |
| Database | PostgreSQL (via Supabase) | Robust for financial data, ACID compliance |
| ORM | Prisma | Declarative schema, automatic migrations, type-safe |
| Authentication | Auth.js (NextAuth v5) | Email magic links, role management |
| Email | Resend + React Email | Modern API, React templates, generous free tier |
| PDF | @react-pdf/renderer | Server-side generation, reusable React templates |
| i18n | next-intl | Robust internationalization for PT/EN |
| Validation | Zod | Shared schema validation frontend/backend |
| File Storage | Supabase Storage | Upload of receipts and documents |
| Hosting | Vercel + Supabase | Automatic deployment, minimal cost, scalable |

### 2.2 High-Level Architecture

The application follows a modular monolithic architecture, where the frontend and backend coexist in the same Next.js project, communicating through Server Actions and API Routes. This approach simplifies development and deployment while maintaining the possibility of extracting services in the future.

**Presentation Layer:** React Server Components for static pages and dashboards, Client Components for interactivity (forms, modals, tables with filtering).

**Business Logic Layer:** Server Actions for mutations (create payment, issue receipt), API Routes for asynchronous operations (email sending, background PDF generation).

**Data Layer:** Prisma ORM with PostgreSQL. All data access logic centralized in service modules (`services/`), never accessed directly from components.

### 2.3 Project Structure

| Directory | Contents |
|-----------|----------|
| `/app` | Pages and layouts (App Router) |
| `/app/[locale]` | Routes with i18n support (pt/en) |
| `/app/[locale]/(admin)` | Protected administration routes |
| `/app/[locale]/(portal)` | Unit owner portal |
| `/app/api` | API Routes (webhooks, cron jobs) |
| `/components` | Reusable React components |
| `/lib` | Utilities, configurations, helpers |
| `/services` | Business logic (financial, email, PDF) |
| `/prisma` | Schema, migrations, seed data |
| `/messages` | Translation files (pt.json, en.json) |
| `/emails` | Email templates (React Email) |
| `/types` | TypeScript types and interfaces |

### 2.4 Multi-Tenant Preparation

Although V1 is single-tenant, the architecture includes a `condominiumId` field in all main tables from the start. This allows a future migration to multi-tenant without database restructuring. Data isolation will be ensured through Row-Level Security (RLS) in PostgreSQL when the multi-tenant feature is activated.

---

## 3. Data Model

### 3.1 Main Entities

The data model is designed to reflect the reality of Portuguese condominium management, including concepts such as permilage (ownership proportion), reserve fund, and different types of fees.

#### 3.1.1 Condominium

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| name | String | Condominium name |
| address | String | Full address |
| nif | String | Tax identification number |
| iban | String? | IBAN for payments |
| fiscalYear | Int | Current fiscal year |
| reserveFundPercentage | Decimal | Reserve fund percentage (min. 10%) |
| settings | JSON | Configuration (currency, receipt format, etc.) |
| createdAt | DateTime | Creation date |

#### 3.1.2 Unit (Fraction)

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| condominiumId | UUID (FK) | Reference to condominium |
| identifier | String | Unit code (e.g.: A, B, 1st Right) |
| type | Enum | `APARTMENT` \| `SHOP` \| `GARAGE` \| `STORAGE` |
| floor | String? | Floor |
| permilage | Decimal | Permilage (0-1000) |
| area | Decimal? | Area in m² |
| currentOwnerId | UUID (FK) | Current owner |
| isActive | Boolean | Active unit |

#### 3.1.3 User

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| email | String | Email (unique, used for login) |
| name | String | Full name |
| phone | String? | Phone number |
| nif | String? | Personal tax ID |
| role | Enum | `ADMIN` \| `OWNER` \| `TENANT` \| `VIEWER` |
| locale | String | Preferred language (pt/en) |
| isActive | Boolean | Active account |
| lastLoginAt | DateTime? | Last login |

#### 3.1.4 Quota (Fee)

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| condominiumId | UUID (FK) | Reference to condominium |
| type | Enum | `ORDINARY` \| `EXTRAORDINARY` \| `RESERVE_FUND` |
| description | String | Fee description |
| totalAmount | Decimal | Total amount to distribute |
| distributionMethod | Enum | `BY_PERMILAGE` \| `EQUAL` \| `CUSTOM` |
| periodStart | Date | Period start |
| periodEnd | Date | Period end |
| dueDate | Date | Payment deadline |
| isRecurring | Boolean | Recurring monthly fee |

#### 3.1.5 Charge (Unit Debit)

Each Charge represents the amount a specific unit must pay, calculated from the Quota:

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| quotaId | UUID (FK) | Reference to quota |
| unitId | UUID (FK) | Debtor unit |
| amount | Decimal | Amount due |
| status | Enum | `PENDING` \| `PAID` \| `PARTIAL` \| `OVERDUE` |
| paidAmount | Decimal | Amount already paid |
| paidAt | DateTime? | Payment date |
| dueDate | Date | Deadline |

#### 3.1.6 Payment

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| chargeId | UUID (FK) | Associated debit |
| unitId | UUID (FK) | Paying unit |
| amount | Decimal | Amount paid |
| method | Enum | `TRANSFER` \| `MBWAY` \| `CASH` \| `CHECK` \| `OTHER` |
| reference | String? | Payment reference |
| paymentDate | Date | Payment date |
| registeredBy | UUID (FK) | Admin who registered |
| receiptNumber | String | Receipt number (sequential) |
| receiptSentAt | DateTime? | When receipt was sent by email |
| notes | String? | Notes |

#### 3.1.7 Expense

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| condominiumId | UUID (FK) | Reference to condominium |
| category | Enum | `MAINTENANCE` \| `CLEANING` \| `INSURANCE` \| `ELEVATOR` \| `UTILITIES` \| `ADMIN` \| `OTHER` |
| description | String | Expense description |
| amount | Decimal | Amount |
| date | Date | Expense date |
| supplier | String? | Supplier |
| invoiceNumber | String? | Supplier invoice number |
| attachmentUrl | String? | Receipt URL (supports multiple via ExpenseAttachment relation) |
| registeredBy | UUID (FK) | Admin who registered |

#### 3.1.8 Announcement

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| condominiumId | UUID (FK) | Reference to condominium |
| title | String | Announcement title |
| content | Text | Content (supports markdown) |
| type | Enum | `INFO` \| `WARNING` \| `URGENT` \| `MAINTENANCE` |
| publishedAt | DateTime | Publication date |
| expiresAt | DateTime? | Expiration date |
| authorId | UUID (FK) | Author |
| sendEmail | Boolean | Also send by email |

#### 3.1.9 Ticket (Issue)

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| condominiumId | UUID (FK) | Reference to condominium |
| reportedBy | UUID (FK) | Reporting unit owner |
| title | String | Issue title |
| description | Text | Detailed description |
| category | Enum | `PLUMBING` \| `ELECTRICAL` \| `STRUCTURAL` \| `NOISE` \| `COMMON_AREAS` \| `OTHER` |
| priority | Enum | `LOW` \| `MEDIUM` \| `HIGH` \| `URGENT` |
| status | Enum | `OPEN` \| `IN_PROGRESS` \| `RESOLVED` \| `CLOSED` |
| attachments | String[] | Photo/document URLs |
| resolvedAt | DateTime? | Resolution date |

### 3.2 Main Relationships

- A **Condominium** has many Units, Users, Quotas, Expenses, Announcements, and Tickets
- A **Unit** belongs to an Owner (User) and can have an associated Tenant (User)
- A **Quota** generates multiple Charges (one per applicable unit)
- A **Charge** can have multiple Payments (partial payments)
- A **Payment** generates a Receipt (PDF receipt)
- A **Ticket** has multiple TicketComments (discussion thread)

---

## 4. Functional Modules — V1

### 4.1 Financial Module

#### 4.1.1 Fee Management — Annual Budget Model

Ordinary fees in CondoClaude are organized around an **Annual Budget**, reflecting the way Portuguese condominiums actually operate: the budget is voted at the AGM (Assembleia Geral) and known up front for the entire fiscal year.

**Annual Budget lifecycle:**

1. **Draft** — The administrator creates a budget for a fiscal year, sets the annual ordinary amount, distribution method, number of installments (default 12), due day of month, reserve-fund percentage snapshot, and whether late-payment penalties apply. The draft can be edited freely and does not generate any charges.
2. **Active** — When the budget is approved at the AGM, the administrator activates it. Activation atomically materializes all installments for the year (typically 12 monthly ordinary quotas) plus their auto-spawned reserve-fund sibling quotas, and creates one Charge per unit per quota.
3. **Superseded** — If the budget needs to be revised mid-year (e.g., a new vote raises the annual amount), the administrator creates a new version. Past months that were already paid are left alone; positive deltas on past months become `ADJUSTMENT` charges, negative deltas become unit credits, and future months are regenerated from the new budget. Only one version is `ACTIVE` per `(condominium, fiscalYear)` at any time.

**Fee kinds:**

- **Ordinary (Budget) fees** — generated from an `AnnualBudget`. The reserve-fund contribution auto-spawns as a sibling quota linked via `parentQuotaId`, with the percentage snapshotted on the budget at activation time.
- **Extraordinary fees** — one-off fees approved at an AGM (e.g., a roof repair). The administrator can split them across N installments with custom due dates or equal-monthly schedules. They do **not** automatically include a reserve-fund contribution.
- **Penalty charges** — see §4.1.6 below.
- **Adjustment charges** — created automatically by mid-year budget revisions to reconcile already-billed periods.

**Distribution methods** (chosen per fee, never global):

- **By permilage** — proportional to each unit's permilage. Required by Portuguese law for ordinary expenses.
- **Equal** — equitable division regardless of permilage. Valid when approved at the AGM.
- **Custom** — manual per-unit values for exceptional cases.

**Late-payment penalties** are configured at the condominium level (grace period in days, type `PERCENTAGE` or `FLAT`, value) and opted-in per fee (`AnnualBudget.penaltyEnabled`, `Quota.penaltyEnabled` for extraordinary fees). A daily cron sweep materializes one penalty charge per offending parent charge (no penalty-on-penalty, no recurring accrual).

**Unit credits** (e.g., from a downward budget revision or an over-payment) live in a `UnitCreditEntry` ledger. They are auto-applied via the standard `registerPayment` flow whenever the unit has a positive balance and outstanding charges, using the same FIFO allocator.

> **💡 No more cron-based monthly generation.** The previous design used a Vercel Cron job to generate one quota per month per recurring template. That has been replaced by the Annual Budget model: all 12 months are materialized in a single transaction when the budget is activated. The daily cron sweep now handles only OVERDUE marking and penalty materialization.

#### 4.1.2 Payment Registration

In V1, payments are manually registered by the administrator. The flow is:

1. The unit owner makes a bank transfer or payment by another method
2. The administrator accesses the panel and registers the payment, indicating unit, amount, method, and reference
3. The system automatically updates the debit (Charge) status and generates a sequential receipt number
4. A PDF receipt is generated and sent by email to the unit owner automatically
5. The payment becomes visible in the unit owner's portal

> **🔮 Future Evolution**
>
> In V2, it will be possible to integrate automatic payments via MB WAY, Multibanco references (through gateways like ifthenpay or eupago) and automatic bank reconciliation.

#### 4.1.3 PDF Receipts

Receipts are generated with `@react-pdf/renderer` and include:

- Condominium name and tax ID
- Unit and owner identification
- Period and fee description
- Amount paid, payment method, and date
- Sequential receipt number (unique per fiscal year)
- Administrator's digital signature (optional)

#### 4.1.4 Expense Management

Expense registration allows categorization, supplier association, and upload of supporting documents (images or PDFs). Pre-defined categories cover the most common types of condominium expenses: maintenance, cleaning, insurance, elevators, utilities, administration, and other.

Each expense can have one or more attachments (receipts, supplier invoices, quotations) stored in Supabase Storage. In V1, upload is done via browser. The storage architecture is agnostic regarding the capture method, which allows a future evolution to direct camera capture in a mobile app or PWA, facilitating immediate expense registration by administrators.

> **📱 Future Evolution — Mobile Capture**
>
> In a future version, administrators will be able to photograph receipts directly in the app, with automatic OCR for extracting amounts and supplier data. The storage backend remains the same — only the input method changes.

#### 4.1.5 Balance Sheet and Reports

The financial dashboard presents:

- Monthly and annual balance: revenue (collected fees) vs. expenses
- Collection status: percentage of fees paid, overdue, and pending
- Reserve fund: current balance and evolution
- Top debtors: units with largest outstanding balances
- Expenses by category: distribution and trends
- Export in PDF and CSV for accounting

#### 4.1.6 Reserve Fund

In accordance with Portuguese legislation, the reserve fund must correspond to **at least 10% of the active annual budget's ordinary amount**. The exact percentage is configurable per condominium (defaulting to 10%) and is **snapshotted onto each `AnnualBudget` at activation time**, so historical reserve-fund obligations are preserved if the percentage changes later.

The reserve-fund contribution is **not a separate fee type** entered manually by the administrator. Instead, it auto-spawns as a sibling quota of every ordinary monthly quota produced by an active budget, linked via `Quota.parentQuotaId`. Each unit's reserve-fund charge is calculated as `parentChargeAmount * reserveFundPercentage / 100`. Extraordinary fees do **not** generate reserve-fund siblings (extraordinary fees are typically for one-off expenses approved separately).

The reserve fund panel on the dashboard shows the configured percentage, the current balance, the monthly evolution, and a compliance badge that warns if the balance falls below the legal minimum.

---

### 4.2 Communication Module

#### 4.2.1 Email System

Email sending is managed through the Resend API, with templates created in React Email for visual consistency. Automated email types include:

| Email Type | Trigger | Recipient |
|-----------|---------|-----------|
| Payment receipt | Payment registration | Unit owner |
| Payment reminder | Overdue fee (automatic) | Unit owner |
| General announcement | Announcement publication (if flagged) | All unit owners |
| New issue | Ticket creation | Administrator |
| Issue update | Ticket status change | Reporting unit owner |
| Welcome | New user registered | New user |
| Monthly summary | Beginning of month (cron) | Administrator |

#### 4.2.2 Announcement Board

The portal includes an announcement feed visible to all unit owners. Announcements support four importance levels (informational, warning, urgent, and maintenance), have an optional expiration date, and can be simultaneously sent by email. The administrator can pin important announcements to the top of the feed.

#### 4.2.3 Issue Tracking System (Tickets)

Unit owners can report problems through a ticket system with the following workflow:

1. Unit owner creates an issue with title, description, category, and priority, and can attach photos
2. The administrator receives an email notification and can comment, change priority, or update status
3. Each status change generates an automatic notification to the unit owner
4. The complete history is recorded for future reference

---

## 5. User Roles and Portal

### 5.1 Roles and Permissions

| Role | Description | Main Permissions |
|------|-------------|-----------------|
| ADMIN | Condominium administrator | Full access: financial, users, settings, communication |
| OWNER | Unit owner | View own receipts, balance sheets, outstanding amounts, create issues, view announcements |
| TENANT | Tenant | View announcements, create issues (no financial access) |
| VIEWER | View only | Read-only access to public information |

### 5.2 Administrator Portal

The administrator has global visibility and management of the entire condominium. They can view data for all units, register payments on behalf of any unit owner, and manage all operations. The panel includes:

- Dashboard with KPIs: current balance, outstanding fees, open issues, upcoming expenses
- Unit and owner management (registry, permilages, ownership changes)
- Global financial management: fees for all units, all payments, all outstanding balances, expenses, and balance sheets
- Communication center (announcements, emails, templates)
- Issue management for all unit owners, with filters and priorities
- Condominium and system settings (distribution methods, categories, etc.)

### 5.3 Unit Owner Portal

Each unit owner can only access their personal information and the condominium's public information. They have no visibility over other units' financial data. The personal area includes:

- Personal financial summary: fees paid, outstanding, and upcoming payments
- History of their payments and download of their PDF receipts
- General condominium balance sheets (aggregated revenue vs. expenses, no per-unit detail)
- Announcement board and notifications
- Creation and tracking of their issues
- Personal profile management and notification preferences

---

## 6. API Design

### 6.1 Server Actions (Mutations)

Write operations use Next.js Server Actions, validated with Zod and protected by authentication middleware:

| Action | Description | Role |
|--------|-------------|------|
| `createQuota` | Create new fee (ordinary/extraordinary) | ADMIN |
| `registerPayment` | Register payment and issue receipt | ADMIN |
| `createExpense` | Register expense with supporting document | ADMIN |
| `createAnnouncement` | Publish announcement to board | ADMIN |
| `createTicket` | Open new issue | OWNER, TENANT |
| `updateTicketStatus` | Change issue status | ADMIN |
| `addTicketComment` | Comment on issue | ALL |
| `updateUnit` | Edit unit data | ADMIN |
| `inviteUser` | Invite new user | ADMIN |
| `updateProfile` | Update personal profile | ALL |

### 6.2 API Routes (Asynchronous Operations)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/cron/generate-quotas` | POST | Automatic monthly fee generation |
| `/api/cron/overdue-reminders` | POST | Send overdue fee reminders |
| `/api/cron/monthly-summary` | POST | Monthly summary to administrator |
| `/api/receipts/[id]/pdf` | GET | PDF receipt generation |
| `/api/reports/balance` | GET | Balance sheet export (PDF/CSV) |
| `/api/webhooks/payment` | POST | Future: payment gateway webhook |

### 6.3 Validation and Security

- All inputs validated with Zod schemas shared between frontend and backend
- Authentication via Auth.js with JWT sessions and email magic links
- Role-based authorization verified in each Server Action and API Route
- Rate limiting on public API Routes
- Native CSRF protection from Next.js Server Actions
- All financial data uses `Decimal` (never `float`) for monetary precision
- Audit log for critical financial operations (who registered, when, what)

---

## 7. Development Roadmap

### 7.1 Phase 1 — Foundation (Weeks 1-3)

- Next.js project setup with TypeScript, Tailwind, shadcn/ui
- Prisma configuration with PostgreSQL (Supabase)
- Database schema implementation and migrations
- Authentication system with Auth.js (magic links)
- Base layout with navigation, sidebar, and role system
- Internationalization (PT/EN) with next-intl
- Seed data for development and testing

### 7.2 Phase 2 — Financial Module (Weeks 4-7)

- Unit and owner CRUD
- Fee creation and distribution (with permilage calculation)
- Manual payment registration
- PDF receipt generation
- Expense registration with supporting document upload
- Financial dashboard with balance sheets and charts
- Reserve fund management
- Report export (PDF and CSV)

### 7.3 Phase 3 — Communication (Weeks 8-10)

- Resend integration for email sending
- React Email templates
- Automatic receipt sending by email
- Announcement board with CRUD and notifications
- Issue tracking system (tickets) with complete workflow
- Automatic overdue fee reminders
- Cron jobs for periodic tasks

### 7.4 Phase 4 — Unit Owner Portal and Polish (Weeks 11-13)

- Unit owner portal with personal financial view
- Receipt and document download
- Notification preferences
- End-to-end testing and bug fixes
- Performance and SEO optimization
- User documentation
- Production deployment

---

### 7.5 Future — V2 and Beyond

| Feature | Priority | Complexity |
|---------|----------|------------|
| MB WAY / Multibanco integration | High | Medium |
| General meetings module (notices, minutes, voting) | High | High |
| Digital signature for meeting minutes | Medium | Medium |
| Automatic bank reconciliation | Medium | High |
| Contract and supplier management | Medium | Low |
| Progressive Web App (PWA) | Medium | Low |
| Multi-tenant with onboarding | Low (V3) | High |
| Electronic voting in general meetings | Low | High |
| Native mobile app (React Native) | Low | High |
| Accounting software integration | Low | Medium |

---

## 8. Infrastructure and Costs

### 8.1 Monthly Cost Estimate

| Service | Plan | Monthly Cost | Notes |
|---------|------|-------------|-------|
| Vercel | Hobby (free) → Pro | €0 → €20 | Free to start; Pro if >1 team member |
| Supabase | Free → Pro | €0 → €25 | 500MB free; more than enough for V1 |
| Resend | Free → Pro | €0 → €20 | 100 emails/day free; sufficient for 30+ units |
| Domain | Annual registration | ~€1 | Optional: custom domain |
| **Total (start)** | | **€0-1/month** | **Free tiers cover V1** |
| **Total (scale)** | | **~€65/month** | **When exceeding free tiers** |

### 8.2 Backups and Recovery

Supabase includes automatic daily backups in the Pro version. For the free version, a weekly cron job will be implemented that exports critical data (financial and user data) to an encrypted JSON file stored in Supabase Storage.

### 8.3 Monitoring

- Vercel Analytics (free): performance and web vitals
- Sentry (free tier): error tracking and alerts
- Health check cron job: daily verification of database and services

---

## 9. Security and GDPR

### 9.1 Data Protection

CondoGest handles personal data (names, emails, tax IDs, financial data) and must comply with the General Data Protection Regulation (GDPR). Implemented measures include:

- Encryption in transit (mandatory HTTPS) and at rest (Supabase encryption)
- Data minimization: collect only what is necessary for condominium management
- Right to erasure: anonymization functionality for former owner data
- Explicit consent for email communications
- Immutable audit log for financial operations
- Retention policy: financial data kept for 10 years (legal obligation), personal data anonymized after leaving the condominium

### 9.2 Application Security

- Passwordless authentication (magic links) eliminates weak password risks
- JWT sessions with configurable expiration
- Content Security Policy (CSP) headers
- Input sanitization on all forms
- Rate limiting on public and authentication endpoints
- Dependencies regularly audited with `npm audit`

---

## 10. Glossary

| Term | Description |
|------|-------------|
| **Permilage** | Each unit's proportion of the total building (in thousandths). Determines the share of common expenses. |
| **Reserve Fund** | Mandatory fund (min. 10% of budget) for extraordinary conservation works. |
| **Ordinary Fee** | Regular monthly payment for the condominium's current expenses. |
| **Extraordinary Fee** | Additional payment for exceptional expenses, approved at a general meeting. |
| **Autonomous Unit (Fraction)** | Independent unit of the building (apartment, shop, garage). |
| **Horizontal Property** | Legal regime that governs buildings with autonomous units and common areas. |
| **Magic Link** | Authentication method via link sent by email, without the need for a password. |
| **Server Action** | Next.js server-side function invoked directly from the frontend. |
| **Cron Job** | Automated task executed periodically (e.g.: monthly fee generation). |
| **RLS** | Row-Level Security: PostgreSQL mechanism for per-tenant data isolation. |
