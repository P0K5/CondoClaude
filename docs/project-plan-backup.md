# CondoClaude — Project Plan Backup

> **Generated:** 2026-03-24
> **Purpose:** Complete record of all epics and story issues for disaster recovery.
> If GitHub issues are lost, this file can be used to recreate the full project structure.

---

## Overview

- **11 Epics** (#15–#25) across 4 development phases
- **66 Active Story Issues** linked as sub-issues to their parent epics
- **17 Closed Duplicates** (#68–#84, #87) — created in a second batch and closed
- **10 Design Specs** in `/docs/design/` (all epics except Epic 11)
- **Project Board Columns:** Backlog → Ready → In progress → In review → Done
- **Status tracked via:** GitHub Project board `Status` field (never labels)
- **Labels used for categorization:** `epic`, `backend`, `frontend`, `designer-required`, `Simple`, `Mid`, `Complex`

---

## Dependency Graph

```
Epic 1 (Foundation) ──┬── Epic 2 (Units & Owners) ──┬── Epic 3 (Fees) ── Epic 4 (Payments) ─┐
                      │                              │                                        │
                      ├── Epic 5 (Expenses) ─────────┴── Epic 6 (Dashboard & Reports)         │
                      │                                                                        │
                      ├── Epic 7 (Email) ──┬── Epic 8 (Announcements) ─────────────────────────┤
                      │                    │                                                    │
                      │                    └── Epic 9 (Tickets) ───────────────────────────────┤
                      │                                                                        │
                      └────────────────────────────────── Epic 10 (Owner Portal) ──────────────┘
                                                                                               │
                                                          Epic 11 (Testing & Deployment) ──────┘
```

---

## Phase 1 — Foundation (Weeks 1–3)

### Epic #15: Project Foundation & Infrastructure
- **Priority:** P0 — Must be completed first, all other epics depend on this
- **Dependencies:** None
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Complex`
- **Design Spec:** `docs/design/epic-1-design-system-and-base-layouts.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 26 | Initialize Next.js project with TypeScript and directory structure | backend | Simple |
| 27 | Configure Tailwind CSS and shadcn/ui with design system tokens | frontend | Simple |
| 28 | Implement Prisma schema for all entities with migrations | backend | Mid |
| 29 | Set up Auth.js v5 with magic link authentication and roles | backend | Mid |
| 30 | Set up next-intl for PT/EN internationalization | frontend | Mid |
| 31 | Build admin layout with sidebar navigation and top bar | frontend, designer-required | Mid |
| 32 | Build owner portal layout with top navigation and footer | frontend, designer-required | Simple |
| 33 | Build authentication pages (sign-in, verify, error) | frontend, designer-required | Simple |
| 34 | Create custom composite UI components (KPICard, StatusBadge, etc.) | frontend, designer-required | Simple |
| 35 | Set up Zod validation schemas for all entities | backend | Simple |
| 36 | Create seed script with realistic test data | backend | Simple |
| 37 | Configure Supabase Storage bucket for file uploads | backend | Simple |

---

## Phase 2 — Financial Module (Weeks 4–7)

### Epic #16: Unit & Owner Management
- **Priority:** P0 — Core entity management, prerequisite for all financial operations
- **Dependencies:** Epic 1 (#15)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-2-unit-owner-management.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 38 | Create unit service layer with CRUD operations | backend | Mid |
| 39 | Create user service layer with CRUD and invitation flow | backend | Mid |
| 40 | Build units listing page with data table and filters | frontend, designer-required | Mid |
| 41 | Build unit detail page with tabs and owner section | frontend, designer-required | Mid |
| 42 | Build unit create/edit form dialog | frontend, designer-required | Simple |
| 43 | Build owners listing page with data table and filters | frontend, designer-required | Simple |
| 44 | Build invite owner dialog with email invitation flow | backend, frontend, designer-required | Simple |
| 45 | Build permilage visualization bar component | frontend, designer-required | Simple |

### Epic #17: Fee Management (Quotas & Charges)
- **Priority:** P0 — Core financial feature
- **Dependencies:** Epic 1 (#15), Epic 2 (#16)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Complex`
- **Design Spec:** `docs/design/epic-3-fee-management.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 46 | Build fee distribution calculation engine | backend | Mid |
| 47 | Implement recurring fee cron job endpoint | backend | Mid |
| 49 | Build fee creation wizard (3-step form) | frontend, designer-required | Mid |
| 51 | Build fee listing page with collection progress | frontend, designer-required | Simple |
| 55 | Build fee detail page with charges table | frontend, designer-required | Simple |
| 85 | Build reserve fund tracking panel | backend, frontend | Simple |

### Epic #18: Payment Registration & PDF Receipts
- **Priority:** P0 — Core financial feature
- **Dependencies:** Epic 1 (#15), Epic 2 (#16), Epic 3 (#17)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Complex`
- **Design Spec:** `docs/design/epic-4-payment-registration-receipts.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 48 | Build payment service layer with receipt numbering | backend | Mid |
| 54 | Implement PDF receipt generation endpoint | backend | Mid |
| 58 | Implement automatic receipt email sending | backend | Simple |
| 63 | Build payment registration form page | frontend, designer-required | Mid |
| 66 | Build payments listing page | frontend, designer-required | Simple |
| 67 | Build payment detail page with audit trail | frontend, designer-required | Simple |

### Epic #19: Expense Management
- **Priority:** P1 — Important but not blocking other financial features
- **Dependencies:** Epic 1 (#15)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-5-expense-management.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 50 | Create expense service layer with CRUD and file management | backend | Mid |
| 52 | Build expense listing page with category KPIs | frontend, designer-required | Simple |
| 57 | Build expense create/edit form with file upload | frontend, designer-required | Mid |
| 61 | Build expense detail page with attachment preview | frontend, designer-required | Simple |

### Epic #20: Financial Dashboard & Reports
- **Priority:** P1 — Depends on fees, payments, and expenses being in place
- **Dependencies:** Epic 3 (#17), Epic 4 (#18), Epic 5 (#19)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-6-financial-dashboard-reports.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 53 | Build dashboard data aggregation service | backend | Mid |
| 59 | Build admin dashboard page with KPIs and charts | frontend, designer-required | Mid |
| 62 | Build reports page with balance sheet and export | backend, frontend, designer-required | Mid |
| 82 | Install and configure Recharts with accessible chart components | frontend | Simple |

---

## Phase 3 — Communication (Weeks 8–10)

### Epic #21: Email System & Templates
- **Priority:** P1 — Required for receipts (Epic 4), reminders, and announcements
- **Dependencies:** Epic 1 (#15), Epic 4 (#18)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-7-email-system-templates.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 56 | Set up Resend integration and email service layer | backend | Mid |
| 60 | Build React Email templates for all email types | frontend, designer-required | Mid |
| 64 | Implement cron jobs for overdue reminders and monthly summary | backend | Mid |
| 65 | Build email template preview page for admin | frontend, designer-required | Simple |
| 86 | Implement announcement service layer with broadcast | backend | Mid |
| 92 | Wire automated email triggers to application events | backend | Simple |

### Epic #22: Announcement Board
- **Priority:** P1 — Core communication feature
- **Dependencies:** Epic 1 (#15), Epic 7 (#21)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-8-announcement-board.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 88 | Build announcement feed page (admin and owner views) | frontend, designer-required | Mid |
| 90 | Build announcement create/edit form with markdown editor | frontend, designer-required | Simple |
| 96 | Add markdown rendering component with sanitization | frontend | Simple |

### Epic #23: Issue Tracking System (Tickets)
- **Priority:** P1 — Core communication feature for owner-admin interaction
- **Dependencies:** Epic 1 (#15), Epic 7 (#21)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Mid`
- **Design Spec:** `docs/design/epic-9-ticket-system.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 89 | Implement ticket service layer with status workflow | backend | Mid |
| 91 | Build ticket listing page (admin view) | frontend, designer-required | Mid |
| 93 | Build ticket detail page with timeline and comments | frontend, designer-required | Mid |
| 94 | Build ticket creation form (owner portal) | frontend, designer-required | Simple |
| 95 | Build owner ticket listing page (portal) | frontend, designer-required | Simple |

---

## Phase 4 — Portal & Polish (Weeks 11–13)

### Epic #24: Unit Owner Portal
- **Priority:** P0 — The primary user-facing experience for unit owners
- **Dependencies:** Epic 1 (#15), Epic 3 (#17), Epic 4 (#18), Epic 8 (#22), Epic 9 (#23)
- **Labels:** `epic`, `backend`, `frontend`, `designer-required`, `Complex`
- **Design Spec:** `docs/design/epic-10-owner-portal.md`

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 97 | Implement portal data service with strict data isolation | backend | Mid |
| 98 | Build owner portal dashboard page | frontend, designer-required | Mid |
| 99 | Build owner payment history page with receipt download | frontend, designer-required | Simple |
| 100 | Build owner profile settings page | frontend, designer-required | Simple |
| 101 | Build notification bell dropdown component | frontend | Simple |

### Epic #25: Testing, Security, Polish & Deployment
- **Priority:** P1 — Final quality gate before production
- **Dependencies:** All previous epics
- **Labels:** `epic`, `backend`, `frontend`, `Complex`
- **Design Spec:** None (technical/infrastructure work — no designer required)

| # | Title | Labels | Complexity |
|---|-------|--------|------------|
| 102 | Set up Playwright E2E tests for critical flows | backend, frontend | Mid |
| 103 | Add unit tests for financial calculation engine | backend | Mid |
| 104 | Implement security hardening (CSP, rate limiting, headers) | backend | Mid |
| 105 | Implement GDPR compliance (anonymization, consent, retention) | backend | Mid |
| 106 | Optimize performance and configure monitoring | backend, frontend | Simple |
| 107 | Configure production deployment (Vercel + Supabase) | backend | Simple |
| 108 | Add Vercel Cron configuration for all scheduled jobs | backend | Simple |

---

## Closed Duplicate Issues (for reference)

These issues were created in a second batch by the Senior Dev and subsequently closed. They are duplicates of earlier open issues. Do **not** recreate these.

| Closed # | Duplicate of | Title |
|----------|-------------|-------|
| 68 | #46 | Implement fee distribution engine and quota service layer |
| 69 | #48 | Implement payment service layer with receipt numbering |
| 70 | #47 | Implement recurring fee cron job and overdue detection |
| 71 | #54 | Build PDF receipt generation endpoint |
| 72 | #50 | Implement expense service layer with file upload |
| 73 | #49 | Build fee creation wizard (3-step form) |
| 74 | #57 | Build expense create/edit form with file upload |
| 75 | #53 | Implement dashboard aggregation service and report generation |
| 76 | #63 | Build payment registration form |
| 77 | #52 | Build expense listing page with KPI cards |
| 78 | #51 | Build fee listing page with collection progress |
| 79 | #66 | Build payments listing page with KPI cards |
| 80 | #59 | Build admin dashboard page with KPI cards and charts |
| 81 | #61 | Build expense detail page with attachment preview |
| 83 | #67 | Build payment detail page with audit trail |
| 84 | #55 | Build fee detail page with charges table |
| 87 | #62 | Build reports page with export functionality |

---

## Key Architectural Decisions (from Senior Dev)

These decisions were made during epic alignment and documented in issue comments:

1. **Authentication:** Auth.js v5 with magic link (email-based, no passwords)
2. **Database:** Prisma ORM with PostgreSQL (Supabase)
3. **File storage:** Supabase Storage buckets
4. **Email:** Resend API with React Email templates
5. **PDF generation:** Server-side (jsPDF or @react-pdf/renderer)
6. **Charts:** Recharts library
7. **Markdown:** react-markdown + rehype-sanitize
8. **i18n:** next-intl for PT/EN
9. **Notifications:** Poll-based (60s interval), not WebSocket
10. **Receipt numbering:** Sequential per year (REC-2026-0001)
11. **Payment allocation:** FIFO (oldest charges first)
12. **Rounding:** Difference assigned to largest permilage unit
13. **Data isolation:** Query-level filtering for owner portal (RLS-style)
14. **GDPR:** Deterministic hash anonymization for departed owners
15. **Cron jobs:** Vercel Cron for recurring fee generation, overdue reminders, monthly summary
16. **Monitoring:** Sentry + Vercel Analytics
17. **Testing:** Playwright (E2E) + Vitest (unit)
18. **Rate limiting:** In-memory for MVP

---

## GitHub Issue ID Reference

These are the GitHub internal IDs (not issue numbers) needed for the `sub_issue_write` API:

```
Epic IDs:
#15 → 4116226305    #16 → 4116227262    #17 → 4116227797
#18 → 4116228133    #19 → 4116229336    #20 → 4116229433
#21 → 4116230068    #22 → 4116231158    #23 → 4116231360
#24 → 4116232009    #25 → 4116233892

Story IDs:
#26 → 4116577847    #27 → 4116578470    #28 → 4116579141
#29 → 4116579828    #30 → 4116580422    #31 → 4116581178
#32 → 4116581652    #33 → 4116582260    #34 → 4116583016
#35 → 4116583695    #36 → 4116584708    #37 → 4116585479
#38 → 4116605725    #39 → 4116606480    #40 → 4116607688
#41 → 4116608691    #42 → 4116609456    #43 → 4116610191
#44 → 4116611019    #45 → 4116611765    #46 → 4116633485
#47 → 4116634334    #48 → 4116635323    #49 → 4116635477
#50 → 4116635584    #51 → 4116660285    #52 → 4116660521
#53 → 4116660814    #54 → 4116660830    #55 → 4116661066
#56 → 4116661121    #57 → 4116661660    #58 → 4116661905
#59 → 4116661968    #60 → 4116662387    #61 → 4116662556
#62 → 4116663156    #63 → 4116663171    #64 → 4116663276
#65 → 4116663559    #66 → 4116664022    #67 → 4116664898
#82 → 4116735452    #85 → 4116737618    #86 → 4116737779
#88 → 4116739247    #89 → 4116739829    #90 → 4116740567
#91 → 4116740974    #92 → 4116742010    #93 → 4116742816
#94 → 4116743923    #95 → 4116744713    #96 → 4116783998
#97 → 4116785413    #98 → 4116786426    #99 → 4116788637
#100 → 4116788706   #101 → 4116788773   #102 → 4116792194
#103 → 4116792275   #104 → 4116792366   #105 → 4116792457
#106 → 4116825423   #107 → 4116825519   #108 → 4116825582
```

---

## Epic-to-Story Mapping (compact)

```
Epic #15 → [26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37]  (12 stories)
Epic #16 → [38, 39, 40, 41, 42, 43, 44, 45]                    (8 stories)
Epic #17 → [46, 47, 49, 51, 55, 85]                             (6 stories)
Epic #18 → [48, 54, 58, 63, 66, 67]                             (6 stories)
Epic #19 → [50, 52, 57, 61]                                     (4 stories)
Epic #20 → [53, 59, 62, 82]                                     (4 stories)
Epic #21 → [56, 60, 64, 65, 86, 92]                             (6 stories)
Epic #22 → [88, 90, 96]                                         (3 stories)
Epic #23 → [89, 91, 93, 94, 95]                                 (5 stories)
Epic #24 → [97, 98, 99, 100, 101]                               (5 stories)
Epic #25 → [102, 103, 104, 105, 106, 107, 108]                  (7 stories)
                                                        Total:   66 stories
```
