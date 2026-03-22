# Design Spec — Owner Portal (Epic 10)

> **Epic:** #24 — Owner Portal
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 2 Units, Epic 3 Fees, Epic 4 Payments, Epic 8 Announcements, Epic 9 Tickets

---

## User goal

Unit owners need a simple, mobile-friendly portal where they can see their financial obligations, download receipts, read condominium announcements, and report/track issues. The portal must feel light and straightforward — owners are not power users and may only log in once a month. Every interaction must be self-explanatory.

---

## User flows

### Flow 1: Owner checks their financial status
1. Owner receives magic link email → clicks → logged into portal
2. Lands on **Personal Dashboard**
3. Sees: outstanding balance, recent payments, next due date
4. Clicks "View all" to see full payment history
5. Downloads a receipt PDF for their records

### Flow 2: Owner views and downloads a receipt
1. Owner navigates to **Payments**
2. Sees table of all their payments with receipt numbers
3. Clicks the download icon → PDF receipt downloads immediately
4. Can also request receipt re-sent to their email

### Flow 3: Owner updates their profile
1. Owner clicks avatar → "Profile Settings"
2. Updates: phone number, preferred language (PT/EN), notification preferences
3. Saves → success toast

---

## Screen layouts

### Owner Dashboard (Personal)

- **Route:** `/portal/dashboard`
- **Purpose:** First thing the owner sees. Must answer: "Do I owe anything? Is anything happening in the building?"

```
┌─ TopBar ─────────────────────────────────────────────┐
│ CondoGest   [Dashboard] [Payments] [Announce] [Issues]│
│ Edifício Sol Nascente                [PT/EN] [🔔] [👤]│
└──────────────────────────────────────────────────────┘

┌─ Welcome ────────────────────────────────────────────┐
│ Olá, João 👋                                         │
│ Fração A — 1.º Andar Dto                             │
└──────────────────────────────────────────────────────┘

┌─ KPI Cards (3 columns) ─────────────────────────────┐
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐  │
│ │ ⏳ Outstanding│ │ ✅ Paid 2026 │ │ 📅 Next Due  │  │
│ │              │ │              │ │              │  │
│ │  € 450,00   │ │ € 1.800,00  │ │ 10/04/2026   │  │
│ │  1 charge   │ │ 4 payments   │ │ € 450,00     │  │
│ └──────────────┘ └──────────────┘ └──────────────┘  │
└──────────────────────────────────────────────────────┘

┌─ Outstanding Charges ────────────────────────────────┐
│                                                       │
│  ⚠️ You have outstanding charges                      │
│                                                       │
│  ┌────────────────────────────────────────────────┐  │
│  │ Monthly Fee — March 2026                       │  │
│  │ € 450,00              Due: 10/03/2026          │  │
│  │                        ● 12 days overdue       │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
│  Payment info: [Bank details / MB reference shown]    │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Recent Payments ────────────────────────────────────┐
│                                                       │
│  REC-2026-043  │ Feb 2026  │ € 450,00  │ [📄 PDF]   │
│  REC-2026-031  │ Jan 2026  │ € 450,00  │ [📄 PDF]   │
│                                                       │
│  [View all payments →]                                │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Latest Announcements ───────────────────────────────┐
│                                                       │
│  🚨 Assembleia Geral — 30 de Março       22/03/2026  │
│  🔧 Manutenção do Elevador               20/03/2026  │
│                                                       │
│  [View all announcements →]                           │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Key design decisions:**
- **Outstanding charges prominently displayed** with a warning card if any are overdue. This is the #1 reason owners visit the portal.
- **Payment bank details shown** near outstanding charges — reduces friction to pay. The admin configures the condominium's bank details (IBAN, MB references if applicable).
- **Recent payments + PDF download** — owners often need receipts for tax purposes.
- **Latest announcements** — keeps owners informed without requiring them to navigate.

**Responsive behavior:**
- **Mobile (<768px):** Single column. KPI cards stack vertically. Touch-friendly card sizes.
- **Desktop:** 3-col KPI row. Content cards in single column (max-width 1200px, centered).

### Payment History Page (Owner)

- **Route:** `/portal/payments`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Payment History                                       │
│ All your payments and receipts                        │
└──────────────────────────────────────────────────────┘

┌─ Tabs ───────────────────────────────────────────────┐
│ [All Payments]  [Outstanding Charges]                 │
└──────────────────────────────────────────────────────┘

=== TAB: All Payments ===

┌─ Year Selector ──────────────────────────────────────┐
│ [2024]  [2025]  [2026 ●]                             │
└──────────────────────────────────────────────────────┘

┌─ Payment Cards ──────────────────────────────────────┐
│                                                       │
│  March 2026                                           │
│  ┌────────────────────────────────────────────────┐  │
│  │ REC-2026-043                                   │  │
│  │ Monthly Fee — February 2026                    │  │
│  │ € 450,00  │  Bank Transfer  │  05/03/2026      │  │
│  │                              [📄] [📧]          │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
│  February 2026                                        │
│  ┌────────────────────────────────────────────────┐  │
│  │ REC-2026-031                                   │  │
│  │ Monthly Fee — January 2026                     │  │
│  │ € 450,00  │  MB WAY         │  08/02/2026      │  │
│  │                              [📄] [📧]          │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
│  January 2026                                         │
│  ┌────────────────────────────────────────────────┐  │
│  │ REC-2026-012                                   │  │
│  │ Monthly Fee — December 2025                    │  │
│  │ € 450,00  │  Bank Transfer  │  10/01/2026      │  │
│  │                              [📄] [📧]          │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
└──────────────────────────────────────────────────────┘

=== TAB: Outstanding Charges ===

┌─ Charges ────────────────────────────────────────────┐
│                                                       │
│  ┌────────────────────────────────────────────────┐  │
│  │ Monthly Fee — March 2026                       │  │
│  │ € 450,00              Due: 10/03/2026          │  │
│  │ ● OVERDUE — 12 days                            │  │
│  └────────────────────────────────────────────────┘  │
│                                                       │
│  No other outstanding charges.                        │
│                                                       │
│  ────────────────────────────────────────────         │
│  💳 Payment Details                                   │
│  IBAN: PT50 0035 0000 1234 5678 9012 3  [📋 Copy]    │
│  Reference: 12345 67890                  [📋 Copy]    │
│  Amount: € 450,00                        [📋 Copy]    │
│  ────────────────────────────────────────────         │
│  ℹ️ After payment, your admin will register it and    │
│  you'll receive a receipt by email.                   │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Receipt download UX:**
- 📄 icon = Download PDF (instant download, no new page)
- 📧 icon = Resend receipt to email (click → confirmation → "Sent!" micro-feedback)
- Both icons have tooltips on hover and `aria-label` for accessibility

**Outstanding charges:**
- Payment bank details shown with **copy-to-clipboard** buttons (IBAN, reference, amount)
- Copy feedback: Button briefly changes to "✓ Copied" for 2 seconds
- This is the most practical UX for owners who need to make bank transfers

**Year selector:** Pill-style buttons for quick year navigation. Current year active by default.

**Grouping:** Payments grouped by month with month headers. Chronological, newest first.

### Profile Settings Page (Owner)

- **Route:** `/portal/profile`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Profile Settings                                      │
│ Manage your account preferences                       │
└──────────────────────────────────────────────────────┘

┌─ Card: Personal Info ────────────────────────────────┐
│                                                       │
│  ┌────┐                                              │
│  │ JS │  João Manuel da Silva                        │
│  └────┘  joao@email.com                              │
│          Unit A — 1.º Andar Dto                      │
│                                                       │
│  ℹ️ To change your name or email, contact your admin. │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Card: Contact & Preferences ────────────────────────┐
│                                                       │
│  Phone           [+351 912 345 678___]                │
│                                                       │
│  Language         (○) Português  (○) English          │
│                                                       │
│  Notifications                                        │
│  ☑ Payment receipts (email)                           │
│  ☑ Payment reminders (email)                          │
│  ☑ Announcements (email)                              │
│  ☑ Ticket updates (email)                             │
│                                                       │
│                              [Save Changes]           │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Card: Security ─────────────────────────────────────┐
│                                                       │
│  Authentication: Magic link (passwordless)            │
│                                                       │
│  Active sessions:                                     │
│  • This device — Chrome, Windows  (current)           │
│  • iPhone — Safari   Last: 20/03/2026  [Revoke]       │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Key decisions:**
- Name, email, and unit assignment are **read-only** for owners — only admins can change these (prevents data integrity issues).
- Phone number is editable by the owner.
- Language preference affects all portal UI text and email language.
- Notification preferences are granular per email type — owners should be able to opt out of non-essential emails.
- Session management is minimal (list + revoke) — passwordless auth means sessions are the security surface.

### Mobile Navigation (Owner Portal)

On mobile (<768px), the top nav collapses to a hamburger menu:

```
┌─────────────────────────────────────────────────────┐
│ ☰ CondoGest              [🔔 2] [👤]                │
├─────────────────────────────────────────────────────┤
│ ┌─────────────────────────────────────────────────┐ │
│ │ 🏠 Dashboard                                    │ │
│ │ 💳 Payments                         ● 1 overdue │ │
│ │ 📢 Announcements                    ● 2 new     │ │
│ │ 🎫 My Issues                                    │ │
│ │ ────────────────                                │ │
│ │ ⚙️ Profile Settings                             │ │
│ │ 🚪 Sign Out                                     │ │
│ └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

- Notification badges next to relevant items (overdue payments, new announcements)
- Full-height slide-in panel from left
- Backdrop overlay closes menu on tap
- Active page highlighted with primary color

---

## Notification Bell Behavior

The notification bell (🔔) in the top bar shows a badge with unread count:

```
┌─ Notification Dropdown ──────────────────────────────┐
│ Notifications                          [Mark all read]│
│                                                       │
│ ┌────────────────────────────────────────────────┐   │
│ │ ● Payment registered — Receipt REC-2026-047    │   │
│ │   22/03/2026 14:33                             │   │
│ └────────────────────────────────────────────────┘   │
│ ┌────────────────────────────────────────────────┐   │
│ │ ● New announcement — Assembleia Geral          │   │
│ │   22/03/2026 10:00                             │   │
│ └────────────────────────────────────────────────┘   │
│ ┌────────────────────────────────────────────────┐   │
│ │ ○ Ticket #10 — Status updated to Resolved      │   │
│ │   21/03/2026 15:30                             │   │
│ └────────────────────────────────────────────────┘   │
│                                                       │
│ [View all notifications]                              │
└──────────────────────────────────────────────────────┘
```

- ● = unread (bold text, primary color dot), ○ = read (normal text, muted dot)
- Click notification → navigate to relevant page
- Dropdown shows last 5, "View all" links to full notifications page
- Badge disappears when all notifications are read

---

## Design tokens / references

- Portal uses the **Owner Portal Layout** from Epic 1 (top nav + centered content)
- KPI cards: Same `KPICard` component, but adapted for personal data (not aggregate)
- Outstanding charges warning: `--status-danger` left border, `--destructive/10` background tint
- Copy buttons: `Copy` icon from Lucide, `--accent` color, micro-feedback animation
- Payment cards: `--card` bg, `--border`, grouped under month headers (`font-heading-3`)
- Notification bell: `Bell` icon, badge uses `--destructive` bg with white text, min-width 20px

---

## Accessibility notes

- Copy-to-clipboard buttons announce "Copied to clipboard" via `aria-live="assertive"`
- Notification dropdown uses `role="menu"` with `role="menuitem"` for each notification
- Unread notifications have `aria-label` prefix: "Unread: [notification text]"
- Mobile navigation uses `role="navigation"` with proper `aria-expanded` state on hamburger
- Outstanding charges section uses `role="alert"` if overdue amounts exist
- All financial amounts have `aria-label` with full text: "Four hundred fifty euros"
- PDF download links specify file type: "Download receipt REC-2026-047 as PDF"
- Year selector uses `role="tablist"` with `role="tab"` and `aria-selected`

---

## Open questions

1. **Multi-unit owners:** If an owner has units A and G1, should the dashboard show combined data or have a unit selector? → *Recommendation: Combined view on dashboard with a breakdown section. Payment history shows a "Unit" filter tab. Most data is already per-unit in the database.*
2. **Portal theme customization:** Should the admin be able to customize portal colors (condo branding)? → *Recommendation: Defer to V2. Use the standard CondoGest theme for V1.*
3. **Real-time notifications:** WebSocket push or polling? → *[Tech question for Senior Dev]* *UX note: Polling every 60 seconds is fine for owners who visit infrequently. Real-time is a V2 enhancement.*
4. **Offline access:** Should the portal work offline (PWA)? → *Recommendation: Defer to V2. Server-rendered pages with good caching are sufficient for V1. PWA adds service worker complexity.*
5. **Payment methods integration:** Should the portal offer online payment (MB WAY API, card payment)? → *Recommendation: V2 feature. For V1, show bank transfer details (IBAN, reference) and let the admin register payments manually after receiving them. This matches the current workflow of most Portuguese condominiums.*
