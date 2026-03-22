# Design Spec — Announcement Board (Epic 8)

> **Epic:** #22 — Announcement Board
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 7 Email Templates

---

## User goal

Administrators publish announcements to keep all unit owners informed about condominium news (maintenance schedules, meeting notices, rule reminders). Owners see these in a clear feed and optionally receive them by email. The system should handle urgency levels so critical information stands out.

---

## User flows

### Flow 1: Admin creates an announcement
1. Admin navigates to **Communication > Announcements**
2. Clicks **"+ New Announcement"**
3. Fills in: title, type (INFO/WARNING/URGENT/MAINTENANCE), content (markdown editor)
4. Optionally sets expiration date
5. Toggles "Send by email" on/off
6. Clicks "Publish" → announcement appears in feed immediately
7. If email toggled on → sent to all active owners

### Flow 2: Owner reads announcements
1. Owner logs into portal → sees announcement badge on nav (if unread)
2. Navigates to **Announcements**
3. Sees chronological feed with pinned items at top
4. Reads announcement → clicks through for full content if needed

---

## Screen layouts

### Announcement Feed (Shared by Admin and Owner)

- **Route (admin):** `/admin/announcements`
- **Route (owner):** `/portal/announcements`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Announcements                  [+ New Announcement]  │
│                                (admin only)           │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Type ▾]  [All / Active only]        │
└──────────────────────────────────────────────────────┘

┌─ Pinned ─────────────────────────────────────────────┐
│ 📌                                                    │
│ ┌────────────────────────────────────────────────┐   │
│ │ 🚨 URGENT            22/03/2026        📌 [⋮]  │   │
│ │                                                 │   │
│ │ Assembleia Geral — 30 de Março                  │   │
│ │                                                 │   │
│ │ A assembleia geral ordinária terá lugar no      │   │
│ │ dia 30 de março às 20:00 na sala de reuniões... │   │
│ │                                                 │   │
│ │ [Read more]                     📧 Sent by email│   │
│ └────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────┘

┌─ Feed ───────────────────────────────────────────────┐
│                                                       │
│ ┌────────────────────────────────────────────────┐   │
│ │ 🔧 MAINTENANCE        20/03/2026          [⋮]  │   │
│ │                                                 │   │
│ │ Manutenção do Elevador                          │   │
│ │                                                 │   │
│ │ O elevador estará indisponível no dia 25 de     │   │
│ │ março, das 9:00 às 17:00...                     │   │
│ │                                                 │   │
│ │ Expires: 26/03/2026             📧 Sent by email│   │
│ └────────────────────────────────────────────────┘   │
│                                                       │
│ ┌────────────────────────────────────────────────┐   │
│ │ ℹ️ INFO                 15/03/2026          [⋮]  │   │
│ │                                                 │   │
│ │ Reciclagem — Novos Horários                     │   │
│ │                                                 │   │
│ │ A recolha de reciclagem passa a ser feita       │   │
│ │ às terças e sextas...                           │   │
│ │                                                 │   │
│ └────────────────────────────────────────────────┘   │
│                                                       │
│ [Load more]                                           │
└──────────────────────────────────────────────────────┘
```

**Type badge design:**

| Type | Badge Color | Icon | Border Left |
|---|---|---|---|
| INFO | `--status-info` bg (light blue) | `Info` | 4px `--status-info` |
| WARNING | `--status-warning` bg (light amber) | `AlertTriangle` | 4px `--status-warning` |
| URGENT | `--status-danger` bg (light red) | `AlertCircle` | 4px `--status-danger` |
| MAINTENANCE | `--muted` bg (light gray) | `Wrench` | 4px `--muted-foreground` |

Each announcement card has a **4px left border** in the type color for quick visual scanning. This ensures the urgency level is visible even when scrolling quickly through many announcements.

**Pinned treatment:** Pinned announcements appear in a distinct "Pinned" section at the top with a pin icon (📌) and a slightly different background (`--secondary`). The section collapses if no pinned items exist.

**Admin-only actions (⋮ menu):** Edit, Pin/Unpin, Delete

### Announcement Create/Edit Form

- **Route:** `/admin/announcements/new`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ New Announcement                                      │
└──────────────────────────────────────────────────────┘

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  Title *          [Manutenção do Elevador___________] │
│                                                       │
│  Type *                                               │
│  ┌──────┐ ┌──────┐ ┌──────┐ ┌────────────┐          │
│  │ℹ Info│ │⚠ Warn│ │🚨 Urg│ │🔧 Mainten. │          │
│  └──────┘ └──────┘ └──────┘ └────────────┘          │
│                                                       │
│  Content *                                            │
│  ┌─ Toolbar: B I • - [] Link ─────────────────────┐  │
│  │                                                 │  │
│  │  O elevador estará indisponível no dia 25 de    │  │
│  │  março, das 9:00 às 17:00, para manutenção      │  │
│  │  anual programada.                              │  │
│  │                                                 │  │
│  │  Pedimos desculpa pelo incómodo.                │  │
│  │                                                 │  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  ☐ Pin this announcement                              │
│                                                       │
│  Expiration Date    [📅 ___________]  (optional)      │
│                     ℹ️ Hidden from feed after this date │
│                                                       │
│  ────────────────────────────────────────────         │
│                                                       │
│  ☑ Send by email to all unit owners                   │
│     📧 This will email ~12 active owners              │
│                                                       │
│                        [Cancel]  [Publish]            │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Markdown editor:**
- Simple toolbar: Bold, Italic, Bullet list, Numbered list, Link
- No image upload in markdown (keep it text-focused)
- Live preview toggle: "Edit" / "Preview" tabs above the text area
- Content area min-height: 200px

**Type selector:** Segmented button group (card-style, similar to Epic 3 distribution method selector). Each option shows icon + label. Selected state uses the type's color.

---

## Markdown Rendering

Announcements support basic markdown in the feed and detail view:

**Supported elements:**
- **Bold** and *italic*
- Bullet lists and numbered lists
- Links (opens in new tab)
- Headings (h2 and h3 only — h1 reserved for the title)
- Horizontal rules

**Not supported (V1):** Images, code blocks, tables — keep content simple.

**Rendering:** Use a lightweight markdown renderer (e.g., `react-markdown` with sanitization). Apply `prose` class for typography consistency.

---

## Design tokens / references

- Announcement cards: `--card` bg, `--border` border, `--shadow-sm`, 4px left accent border
- Type badges: Use `StatusBadge` variant (Epic 1), mapped to announcement types
- Pin icon: Lucide `Pin`, `--status-warning` color when pinned
- Markdown content: Tailwind `prose` class for consistent typography
- "Sent by email" indicator: Small `Mail` icon + muted text at card footer

---

## Accessibility notes

- Type badges include text label, not just color/icon
- Announcement cards are `<article>` elements with proper heading hierarchy
- Pinned section uses `aria-label="Pinned announcements"`
- Markdown content is sanitized (no raw HTML injection)
- Feed uses infinite scroll with "Load more" button (not auto-load — gives user control)
- Type selector uses `role="radiogroup"` with `role="radio"` for each option
- Expiration warning uses `aria-live="polite"` to announce when an announcement is about to expire

---

## Open questions

1. **Read tracking:** Should we track which owners have read which announcements? → *Recommendation: Not for V1. Adds complexity without clear user value. Email delivery confirmation is sufficient.*
2. **Draft mode:** Should admins be able to save announcement drafts? → *Recommendation: Yes — simple draft/published status. Drafts visible only to admin, not in owner feed. Prevents accidental publish of incomplete content.*
3. **Edit after publish:** Can admins edit published announcements? → *Recommendation: Yes, with a note "Edited on [date]" shown on the card. Email is not re-sent (it's a point-in-time notification).*
