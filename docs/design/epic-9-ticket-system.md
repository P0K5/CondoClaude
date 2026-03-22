# Design Spec — Ticket / Issue Reporting System (Epic 9)

> **Epic:** #23 — Ticket / Issue Reporting System
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 7 Email Templates

---

## User goal

Unit owners need to report issues (water leaks, broken lights, noise complaints) to the administration and track the resolution. Administrators need to manage incoming tickets, assign priority, update status, and communicate resolution back to owners. The system must feel responsive and transparent — owners should always know the status of their issue.

---

## User flows

### Flow 1: Owner creates a ticket
1. Owner navigates to **Tickets** in portal
2. Clicks **"+ Report Issue"**
3. Fills in: title, category (dropdown), priority (LOW/MEDIUM/HIGH), description (text area)
4. Optionally uploads photos (up to 5 images)
5. Submits → success toast → ticket appears in "My Tickets" list
6. Admin receives email notification (Epic 7)

### Flow 2: Admin triages and resolves a ticket
1. Admin sees new ticket notification (bell badge + email)
2. Navigates to **Communication > Tickets**
3. Opens ticket detail page
4. Reviews details and photos
5. Adds internal comment or public reply
6. Updates status: OPEN → IN_PROGRESS → RESOLVED → CLOSED
7. Owner receives email notification on each status change

### Flow 3: Owner checks ticket status
1. Owner navigates to **Tickets** in portal
2. Sees list of their tickets with current status badges
3. Clicks a ticket → sees full timeline of updates and admin comments
4. Can add a follow-up comment
5. Once resolved, owner can "Confirm Resolution" or "Reopen"

---

## Screen layouts

### Ticket Listing Page (Admin)

- **Route:** `/admin/tickets`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Tickets                                               │
│ Manage reported issues                                │
└──────────────────────────────────────────────────────┘

┌─ KPI Cards ──────────────────────────────────────────┐
│ Open          │ In Progress    │ Avg Resolution       │
│ 6             │ 3              │ 4.2 days             │
│ 2 high prio   │                │ ↓ 0.8 days           │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Status ▾]  [Priority ▾]  [Cat. ▾]  │
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ # │ Title              │ Reporter   │ Cat.    │ Prio│ Status      │ Created  │ ⋮│
│───┼────────────────────┼────────────┼─────────┼─────┼─────────────┼──────────┼──│
│ 12│ Fuga de água hall  │ João (A)   │ Plumb.  │ 🔴  │ ● OPEN      │ 22/03/26 │ ⋮│
│ 11│ Luz partida 2.º piso│ Maria (B) │ Elect.  │ 🟡  │ ● IN PROGRESS│ 20/03/26│ ⋮│
│ 10│ Barulho excessivo  │ Ana (D)    │ Noise   │ 🟢  │ ● RESOLVED  │ 18/03/26 │ ⋮│
│  9│ Portão garagem     │ Pedro (C)  │ Maint.  │ 🟡  │ ● CLOSED    │ 15/03/26 │ ⋮│
├──────────────────────────────────────────────────────┤
│ Showing 1-20 of 24    [< 1 2 >]                     │
└──────────────────────────────────────────────────────┘
```

**Priority indicators:**
| Priority | Badge | Icon |
|---|---|---|
| HIGH | Red bg, white text | `AlertCircle` 🔴 |
| MEDIUM | Amber bg, dark text | `AlertTriangle` 🟡 |
| LOW | Green bg, dark text | `ArrowDown` 🟢 |

**Status badges:**
| Status | Badge Color | Description |
|---|---|---|
| OPEN | Blue (`--status-info`) | Newly reported, awaiting admin |
| IN_PROGRESS | Amber (`--status-warning`) | Admin is working on it |
| RESOLVED | Green (`--status-success`) | Issue fixed, awaiting owner confirmation |
| CLOSED | Gray (`--muted`) | Confirmed resolved or auto-closed |

### Ticket Listing Page (Owner Portal)

- **Route:** `/portal/tickets`
- Simpler view — only shows the owner's own tickets

```
┌─ PageHeader ─────────────────────────────────────────┐
│ My Issues                           [+ Report Issue] │
└──────────────────────────────────────────────────────┘

┌─ Tabs ───────────────────────────────────────────────┐
│ [Active (3)]  [Resolved (8)]  [All]                  │
└──────────────────────────────────────────────────────┘

┌─ Card List ──────────────────────────────────────────┐
│                                                       │
│ ┌────────────────────────────────────────────────┐   │
│ │ #12  Fuga de água no hall              🔴 HIGH  │   │
│ │ Canalização                    ● OPEN           │   │
│ │ Reported 22/03/2026            Last update: —   │   │
│ └────────────────────────────────────────────────┘   │
│                                                       │
│ ┌────────────────────────────────────────────────┐   │
│ │ #10  Barulho excessivo                 🟢 LOW   │   │
│ │ Ruído                          ● RESOLVED       │   │
│ │ Reported 18/03/2026            Updated 21/03    │   │
│ │                                                 │   │
│ │ [✓ Confirm Resolution]  [↻ Reopen]              │   │
│ └────────────────────────────────────────────────┘   │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Rationale for card list (owner) vs data table (admin):** Owners have few tickets and want a scannable, visual layout. Admins need sortable, filterable tabular data to manage many tickets efficiently.

### Ticket Detail Page (Shared, with role-based actions)

- **Route (admin):** `/admin/tickets/[id]`
- **Route (owner):** `/portal/tickets/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────┐
│ Tickets > #12 Fuga de água no hall                    │
└──────────────────────────────────────────────────────┘

┌─ Card: Ticket Info ──────────────────────────────────┐
│                                                       │
│  #12 — Fuga de água no hall                           │
│                                                       │
│  Reporter:   João Silva (Unit A)                      │
│  Category:   Canalização                              │
│  Priority:   🔴 HIGH                                  │
│  Status:     ● OPEN                [Change Status ▾]  │
│  Created:    22/03/2026 14:30          (admin only)   │
│                                                       │
│  Description:                                         │
│  Existe uma fuga de água visível no teto do hall do   │
│  1.º andar, junto ao elevador. A mancha está a        │
│  aumentar.                                            │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Photos ─────────────────────────────────────────────┐
│                                                       │
│  ┌──────────┐  ┌──────────┐                          │
│  │          │  │          │                           │
│  │ [Photo1] │  │ [Photo2] │                           │
│  │          │  │          │                           │
│  └──────────┘  └──────────┘                          │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Timeline ───────────────────────────────────────────┐
│                                                       │
│  ○ 22/03/2026 14:30 — Ticket created by João Silva   │
│  │                                                    │
│  │  "Existe uma fuga de água visível no teto do       │
│  │   hall do 1.º andar..."                            │
│  │                                                    │
│  ○ 22/03/2026 16:45 — Admin comment                  │
│  │                                                    │
│  │  "Obrigado pelo reporte. Vamos enviar o            │
│  │   canalizador amanhã de manhã."                    │
│  │                                                    │
│  ○ 23/03/2026 11:00 — Status changed to IN_PROGRESS  │
│  │  by Admin User                                     │
│  │                                                    │
│  ○ 23/03/2026 15:30 — Admin comment                  │
│     "Reparação concluída. O canalizador substituiu    │
│      o tubo danificado."                              │
│     📎 photo_repair.jpg                               │
│                                                       │
│  [+ Add comment]                                      │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Add Comment ────────────────────────────────────────┐
│                                                       │
│  ┌─────────────────────────────────────────────────┐ │
│  │ Write your comment...                           │ │
│  │                                                 │ │
│  └─────────────────────────────────────────────────┘ │
│                                                       │
│  [📎 Attach photo]           [Post Comment]           │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Timeline design:**
- Vertical line connecting events (left side)
- Circle markers (○) for each event
- Color-coded circles: Blue (creation), Gray (comment), Amber (status change), Green (resolved)
- Comments show author name, timestamp, and content
- Attachments inline within timeline entries
- Status changes shown as system events (no author avatar, italicized)

**Admin-only elements:**
- "Change Status" dropdown in ticket info card
- Priority can be changed by admin
- Internal notes (visible only to admins) — styled differently (dashed border, muted background, "🔒 Internal" label)

**Owner-only elements:**
- "Confirm Resolution" and "Reopen" buttons appear when status = RESOLVED

### Ticket Creation Form (Owner Portal)

- **Route:** `/portal/tickets/new`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Report an Issue                                       │
│ Tell us about a problem in the condominium            │
└──────────────────────────────────────────────────────┘

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  Title *              [Fuga de água no hall_________] │
│                                                       │
│  Category *           [Canalização / Plumbing    ▾]   │
│                                                       │
│  Priority *                                           │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐           │
│  │ 🟢 Low   │  │ 🟡 Medium│  │ 🔴 High  │           │
│  │ Can wait │  │ Should   │  │ Needs    │           │
│  │          │  │ fix soon │  │ immediate│           │
│  │          │  │          │  │ attention│           │
│  └──────────┘  └──────────┘  └──────────┘           │
│                                                       │
│  Description *                                        │
│  ┌─────────────────────────────────────────────────┐ │
│  │ Describe the issue in detail...                 │ │
│  │ Where is it? When did you first notice it?      │ │
│  │                                                 │ │
│  │                                                 │ │
│  └─────────────────────────────────────────────────┘ │
│                                                       │
│  Photos                                  (optional)   │
│  ┌─────────────────────────────────────────────────┐ │
│  │                                                 │ │
│  │   📷 Drop photos here or click to upload        │ │
│  │   JPG, PNG up to 5MB • Max 5 photos            │ │
│  │                                                 │ │
│  └─────────────────────────────────────────────────┘ │
│                                                       │
│                         [Cancel]  [Submit Report]     │
└──────────────────────────────────────────────────────┘
```

**Category options:**
| Category | Icon |
|---|---|
| Plumbing (Canalização) | `Droplets` |
| Electrical (Eletricidade) | `Zap` |
| Elevator (Elevador) | `ArrowUpDown` |
| Common Areas (Áreas Comuns) | `Building` |
| Noise (Ruído) | `Volume2` |
| Cleaning (Limpeza) | `Sparkles` |
| Security (Segurança) | `Shield` |
| Other (Outro) | `MoreHorizontal` |

**Priority selector:** Card-style radio buttons with helper text explaining each level. Helps owners choose appropriate priority (reduces false "HIGH" reports).

**Photo upload:**
- Same UX as expense attachments (Epic 5) but limited to images only (no PDFs)
- Max 5 photos
- Camera capture option on mobile (via `accept="image/*" capture="environment"`)
- Thumbnail preview with remove button

---

## Design tokens / references

- Timeline: 2px vertical line `--border` color, circle markers 12px diameter
- Timeline circle colors: `--status-info` (creation), `--muted-foreground` (comment), `--status-warning` (status change), `--status-success` (resolved)
- Internal notes: dashed 2px `--border` border, `--secondary` background
- Priority card selector: same interaction pattern as Epic 3 distribution method and Epic 8 type selector
- Photo thumbnails: `--radius-md`, `--shadow-sm`, same as Epic 5

---

## Accessibility notes

- Timeline uses `<ol>` (ordered list) semantically, with each event as `<li>`
- Status changes announced with `aria-live="polite"`
- Priority selector uses `role="radiogroup"` with descriptive labels
- Photos have `alt` text: "Photo [N] attached to ticket #[id]"
- "Confirm Resolution" and "Reopen" buttons have `aria-describedby` explaining the action
- Comment text area labeled "Add a comment to ticket #[id]"
- Timeline entries include timestamps as `<time>` elements

---

## Open questions

1. **Auto-close resolved tickets:** Should tickets in RESOLVED status auto-close after N days if the owner doesn't respond? → *Recommendation: Yes — auto-close after 7 days with a system comment: "Auto-closed after 7 days. Reopen if the issue persists." Send email notification before closing.*
2. **Ticket categories:** Are the listed categories sufficient, or should admins be able to create custom categories? → *Recommendation: Fixed categories for V1. Custom categories add admin complexity without clear benefit for small condominiums.*
3. **Private tickets:** Should owners be able to mark a ticket as private (visible only to admin and reporter)? → *Recommendation: All tickets are private by default — owners only see their own tickets. Admins see all. No need for a visibility toggle.*
4. **Satisfaction rating:** Should owners rate the resolution? → *Recommendation: Defer to V2. Keep V1 simple with just Confirm/Reopen.*
