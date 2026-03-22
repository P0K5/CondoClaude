# Design Spec — Unit & Owner Management (Epic 2)

> **Epic:** #16 — Unit & Owner Management
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System

---

## User goal

The administrator needs to manage all condominium units (fractions) and their owners: create units with property details, assign owners, invite new users, track ownership changes, and ensure permilage totals are correct. This is the data foundation for all financial operations.

---

## User flows

### Flow 1: Create a new unit
1. Admin navigates to **Units** in sidebar
2. Clicks **"+ Add Unit"** button in PageHeader
3. Modal or page opens with unit form
4. Fills in: identifier, type (dropdown), floor, permilage, area
5. Optionally assigns an existing owner
6. Submits → success toast → redirected to unit listing
7. Permilage warning appears if total across all units ≠ 1000

### Flow 2: Invite a new owner
1. Admin navigates to **Owners** in sidebar
2. Clicks **"+ Invite Owner"**
3. Fills in: name, email, phone (optional), NIF (optional), role (default: OWNER)
4. Submits → invitation email sent → user appears in listing with "Invited" status
5. Owner receives magic link email → clicks → account activated
6. Admin can then assign the owner to a unit

### Flow 3: Change unit ownership
1. Admin opens unit detail page
2. Clicks **"Change Owner"** in the owner section
3. Selects new owner from dropdown (or invites new one inline)
4. Confirms → previous owner moved to ownership history → new owner assigned
5. Previous owner retains access to their historical financial data

---

## Screen layouts

### Units Listing Page

- **Purpose:** Overview of all condominium units with key data at a glance
- **Route:** `/admin/units`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Units                                  [+ Add Unit]  │
│ Manage condominium fractions                         │
└──────────────────────────────────────────────────────┘

┌─ Permilage Summary Bar ─────────────────────────────┐
│ Total Permilage: [946 / 1000] ████████████████░░░░   │
│ ⚠️ 54‰ unassigned — permilage should total 1000      │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search units...]  [Type ▾]  [Status ▾]  [Reset] │
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ Unit    │ Type      │ Floor │ ‰     │ Owner       │ ⋮│
│─────────┼───────────┼───────┼───────┼─────────────┼──│
│ A       │ 🏠 Apt    │ 1st   │ 150   │ João Silva  │ ⋮│
│ B       │ 🏠 Apt    │ 1st   │ 150   │ Maria Costa │ ⋮│
│ C       │ 🏪 Shop   │ Gnd   │ 200   │ Pedro Ltd   │ ⋮│
│ G1      │ 🚗 Garage │ -1    │ 50    │ João Silva  │ ⋮│
│ ...     │           │       │       │             │   │
├──────────────────────────────────────────────────────┤
│ Showing 1-10 of 12 units    [< 1 2 >]               │
└──────────────────────────────────────────────────────┘
```

**Key interactions:**
- Click row → navigate to unit detail page
- Kebab menu (⋮): View, Edit, Deactivate
- Permilage bar updates in real-time after edits
- Type column uses icons + text: 🏠 Apartment, 🏪 Shop, 🚗 Garage, 📦 Storage

**States:**
- **Empty:** EmptyState component — "No units yet. Add your first unit to get started." + CTA
- **Loading:** Skeleton rows
- **Error:** Error banner above table with retry

### Unit Detail Page

- **Purpose:** Full unit information with owner details and financial summary
- **Route:** `/admin/units/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────┐
│ Units > Unit A                                        │
└──────────────────────────────────────────────────────┘

┌─ PageHeader ─────────────────────────────────────────┐
│ Unit A — 1st Floor Apartment         [Edit] [⋮ More] │
└──────────────────────────────────────────────────────┘

┌─────────────────────────┬────────────────────────────┐
│ Unit Details             │ Current Owner              │
│                         │                            │
│ Type:  🏠 Apartment      │ 👤 João Silva              │
│ Floor: 1st              │ joao@email.com             │
│ ‰:     150              │ NIF: 123456789             │
│ Area:  85 m²            │ Since: Jan 2024            │
│ Status: ● Active        │                            │
│                         │ [Change Owner]             │
└─────────────────────────┴────────────────────────────┘

┌─ Tabs ───────────────────────────────────────────────┐
│ [Financial Summary] [Payment History] [Owner History] │
├──────────────────────────────────────────────────────┤
│                                                       │
│ ┌─ KPI Cards (3-col) ─────────────────────────────┐  │
│ │ Outstanding    │ Paid (Year)    │ Next Due      │  │
│ │ € 450,00      │ € 1.800,00     │ Apr 1, 2026   │  │
│ │ ▲ 2 charges   │                │ € 150,00      │  │
│ └──────────────────────────────────────────────────┘  │
│                                                       │
│ (Tab content: table of charges/payments/history)      │
└──────────────────────────────────────────────────────┘
```

### Unit Create/Edit Form

- **Purpose:** Create or edit a unit
- **Layout:** Modal (for quick creation) or full page (for editing with more context)

```
┌─ Dialog: Add Unit ───────────────────────────────────┐
│                                                  [✕] │
│  Identifier *     [________]   (e.g., A, 1-D, G3)   │
│                                                       │
│  Type *           [Apartment        ▾]                │
│                                                       │
│  Floor            [________]   (optional)             │
│                                                       │
│  Permilage (‰) *  [________]   / 1000                │
│                    Current total: 946‰                │
│                                                       │
│  Area (m²)        [________]   (optional)             │
│                                                       │
│  Owner            [Select owner...     ▾]             │
│                   or [+ Invite new owner]             │
│                                                       │
│                        [Cancel]  [Create Unit]        │
└──────────────────────────────────────────────────────┘
```

**Validation:**
- Identifier: required, unique within condominium
- Type: required, enum selection
- Permilage: required, number 1-1000, show running total
- Owner: optional at creation (can assign later)

### Owners Listing Page

- **Route:** `/admin/owners`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Owners & Users                      [+ Invite Owner] │
│ Manage unit owners and system users                   │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Role ▾]  [Status ▾]  [Reset]       │
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ Name          │ Email            │ Role   │ Units │ ⋮│
│───────────────┼──────────────────┼────────┼───────┼──│
│ João Silva    │ joao@email.com   │ OWNER  │ A, G1 │ ⋮│
│ Maria Costa   │ maria@email.com  │ OWNER  │ B     │ ⋮│
│ Admin User    │ admin@condo.pt   │ ADMIN  │ —     │ ⋮│
│ ○ Pedro Santos│ pedro@email.com  │ OWNER  │ —     │ ⋮│
│   ↳ Invited (pending)                              │  │
└──────────────────────────────────────────────────────┘
```

- Pending invitations shown with muted styling + "Invited" badge
- Role shown as badge with color: ADMIN=primary, OWNER=default, TENANT=secondary
- Units column shows linked unit identifiers

### Invite Owner Dialog

```
┌─ Dialog: Invite Owner ───────────────────────────────┐
│                                                  [✕] │
│  Name *           [________]                          │
│                                                       │
│  Email *          [________]                          │
│                                                       │
│  Phone            [________]   (optional)             │
│                                                       │
│  NIF              [________]   (optional)             │
│                                                       │
│  Role             [Owner             ▾]               │
│                                                       │
│  📧 An invitation email with a magic link will be     │
│  sent to this address.                                │
│                                                       │
│                     [Cancel]  [Send Invitation]       │
└──────────────────────────────────────────────────────┘
```

### Permilage Visualization

A visual indicator that helps the admin understand the permilage distribution at a glance:

```
┌─ Permilage Distribution ─────────────────────────────┐
│                                                       │
│ Total: 946 / 1000 ‰                                  │
│ ┌────────────────────────────────────────────┬──┐    │
│ │ A:150 │ B:150 │ C:200 │ D:150 │ E:146 │G1│G2│ ?? │
│ └────────────────────────────────────────────┴──┘    │
│                                          54‰ free    │
│                                                       │
│ ⚠️ Permilage does not total 1000‰                     │
└──────────────────────────────────────────────────────┘
```

- Stacked horizontal bar, each segment proportional to unit's permilage
- Segments colored by unit type (apartment=blue, shop=green, garage=gray, storage=amber)
- Missing permilage shown as hatched/empty segment
- Warning when total ≠ 1000

---

## Design tokens / references

- All components reference Epic 1 design system tokens
- Unit type icons: Lucide icons — `Home` (apt), `Store` (shop), `Car` (garage), `Package` (storage)
- Permilage bar: custom component using `--primary` and unit-type semantic colors
- Status badges: Active = `success`, Inactive = `muted`, Invited = `info`

---

## Accessibility notes

- Unit type selector uses `aria-label` to describe each option
- Permilage bar has `role="img"` with `aria-label` describing the distribution
- Permilage warnings use `role="alert"` for screen reader announcement
- Tables use proper `<th scope="col">` headers
- All modals trap focus and close with Escape
- Invitation status announced via `aria-live` after sending

---

## Open questions

1. **Bulk import (CSV):** The epic mentions this as nice-to-have. Should we design the UI for V1 or defer? → *Recommendation: Defer to avoid scope creep. The unit creation dialog is sufficient for condominiums with typical 10-30 units.*
2. **Owner history:** How detailed should ownership history be? Just dates and names, or include reason for change? → *Recommendation: Date, previous owner, new owner. Keep it simple for V1.*
3. **Multi-unit owners:** An owner can own multiple units. Should the owner detail page show all their units? → *Recommendation: Yes, with financial summaries per unit.*
