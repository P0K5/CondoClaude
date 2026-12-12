# Design Spec — Design System & Base Layouts (Epic 1)

> **Epic:** #15 — Project Foundation & Infrastructure
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22

---

## User goal

Administrators and unit owners need a clear, professional, and easy-to-navigate interface that immediately communicates trust (this is financial software) and helps them accomplish tasks efficiently. The design system must ensure visual consistency across the entire application and provide a foundation that all subsequent epics build on.

---

## 1. Design Tokens

### 1.1 Color Palette

The palette is built for a **professional financial/property management** context. It must convey trust, clarity, and calmness. We use shadcn/ui's CSS variable system mapped to HSL values.

| Token                      | HSL Value     | Hex (approx) | Usage                                        |
| -------------------------- | ------------- | ------------ | -------------------------------------------- |
| `--primary`                | `222 47% 31%` | `#2A3F6F`    | Primary actions, sidebar active state, links |
| `--primary-foreground`     | `210 40% 98%` | `#F8FAFC`    | Text on primary backgrounds                  |
| `--secondary`              | `210 40% 96%` | `#F1F5F9`    | Secondary buttons, subtle backgrounds        |
| `--secondary-foreground`   | `222 47% 11%` | `#0F172A`    | Text on secondary backgrounds                |
| `--accent`                 | `199 89% 48%` | `#0EA5E9`    | Highlights, info badges, hover states        |
| `--accent-foreground`      | `210 40% 98%` | `#F8FAFC`    | Text on accent backgrounds                   |
| `--destructive`            | `0 84% 60%`   | `#EF4444`    | Delete actions, errors, overdue badges       |
| `--destructive-foreground` | `210 40% 98%` | `#F8FAFC`    | Text on destructive backgrounds              |
| `--muted`                  | `210 40% 96%` | `#F1F5F9`    | Disabled elements, muted text backgrounds    |
| `--muted-foreground`       | `215 16% 47%` | `#64748B`    | Secondary text, placeholders                 |
| `--background`             | `0 0% 100%`   | `#FFFFFF`    | Page background                              |
| `--foreground`             | `222 47% 11%` | `#0F172A`    | Primary text                                 |
| `--card`                   | `0 0% 100%`   | `#FFFFFF`    | Card backgrounds                             |
| `--card-foreground`        | `222 47% 11%` | `#0F172A`    | Card text                                    |
| `--border`                 | `214 32% 91%` | `#E2E8F0`    | Borders, dividers                            |
| `--input`                  | `214 32% 91%` | `#E2E8F0`    | Input borders                                |
| `--ring`                   | `222 47% 31%` | `#2A3F6F`    | Focus rings                                  |

**Semantic colors (status):**

| Token              | HSL Value     | Hex (approx) | Usage                           |
| ------------------ | ------------- | ------------ | ------------------------------- |
| `--status-success` | `142 71% 45%` | `#22C55E`    | Paid badges, success toasts     |
| `--status-warning` | `38 92% 50%`  | `#F59E0B`    | Partial payment, pending states |
| `--status-danger`  | `0 84% 60%`   | `#EF4444`    | Overdue, urgent priority        |
| `--status-info`    | `199 89% 48%` | `#0EA5E9`    | Informational badges, links     |

**Rationale:** The deep navy primary (`#2A3F6F`) conveys professionalism and financial trustworthiness. The sky blue accent provides energy without casualness. Status colors follow universally understood conventions (green=good, amber=caution, red=problem).

### 1.2 Typography

Using **Inter** (via `next/font/google`) — an excellent UI typeface with clear number rendering (critical for financial data).

| Token              | Size            | Weight         | Line Height | Usage                                 |
| ------------------ | --------------- | -------------- | ----------- | ------------------------------------- |
| `--font-heading-1` | 30px / 1.875rem | 700 (bold)     | 1.2         | Page titles                           |
| `--font-heading-2` | 24px / 1.5rem   | 600 (semibold) | 1.3         | Section headings                      |
| `--font-heading-3` | 20px / 1.25rem  | 600 (semibold) | 1.4         | Card titles, subsections              |
| `--font-body`      | 16px / 1rem     | 400 (regular)  | 1.5         | Body text, form labels                |
| `--font-body-sm`   | 14px / 0.875rem | 400 (regular)  | 1.5         | Table cells, secondary text, captions |
| `--font-caption`   | 12px / 0.75rem  | 500 (medium)   | 1.4         | Badges, timestamps, helper text       |
| `--font-mono`      | 14px / 0.875rem | 400 (regular)  | 1.5         | Receipt numbers, financial figures    |

**Number formatting:** All monetary values use `font-variant-numeric: tabular-nums` for proper column alignment in tables.

**Rationale:** Inter has excellent legibility at small sizes (important for dense data tables) and clear numeral differentiation (critical when displaying financial amounts).

### 1.3 Spacing Scale

Following a 4px base unit with Tailwind's spacing scale:

| Token      | Value | Usage                                        |
| ---------- | ----- | -------------------------------------------- |
| `space-1`  | 4px   | Tight gaps (icon-to-text)                    |
| `space-2`  | 8px   | Compact spacing (badge padding, inline gaps) |
| `space-3`  | 12px  | Standard input padding, small card gaps      |
| `space-4`  | 16px  | Default component gap, card padding (sm)     |
| `space-6`  | 24px  | Card padding (md), section spacing           |
| `space-8`  | 32px  | Card padding (lg), major section gaps        |
| `space-12` | 48px  | Page-level section separators                |
| `space-16` | 64px  | Page top/bottom padding                      |

### 1.4 Border Radius

| Token           | Value  | Usage                           |
| --------------- | ------ | ------------------------------- |
| `--radius-sm`   | 6px    | Badges, small buttons           |
| `--radius-md`   | 8px    | Inputs, standard buttons, cards |
| `--radius-lg`   | 12px   | Modals, large cards, dropdowns  |
| `--radius-full` | 9999px | Avatars, circular elements      |

### 1.5 Shadows

| Token         | Value                         | Usage                     |
| ------------- | ----------------------------- | ------------------------- |
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)`  | Cards at rest             |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.07)`  | Cards on hover, dropdowns |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, overlays          |

---

## 2. Component Library (shadcn/ui Mapping)

All components use shadcn/ui as the base. Below are project-specific configurations and customizations.

### 2.1 Core Components

| Component        | shadcn/ui Base   | Customization                                                                                                                                                           |
| ---------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**       | `Button`         | Variants: `default` (primary navy), `secondary`, `destructive`, `outline`, `ghost`, `link`. Size: `sm`, `default`, `lg`. All buttons min-height 40px for touch targets. |
| **Input**        | `Input`          | Height: 40px. Border: `--border`. Focus: 2px ring `--ring`. Error state: red border + helper text below.                                                                |
| **Select**       | `Select`         | Same height as Input. Chevron icon right-aligned.                                                                                                                       |
| **Table**        | `Table`          | Striped rows (alternate `--secondary` background). Sticky header. Hover row highlight. Tabular nums for monetary columns.                                               |
| **Card**         | `Card`           | Padding: `space-6`. Border: `--border`. Shadow: `--shadow-sm`. Hover: `--shadow-md` (when clickable).                                                                   |
| **Badge**        | `Badge`          | Status variants: `success` (green), `warning` (amber), `danger` (red), `info` (blue), `default` (gray). Size: compact (font-caption).                                   |
| **Dialog/Modal** | `Dialog`         | Max-width: 480px (sm), 640px (md), 800px (lg). Overlay: semi-transparent dark.                                                                                          |
| **Toast**        | `Sonner`         | Position: bottom-right. Auto-dismiss: 5s (info), persistent (error). Variants: success, error, info, warning.                                                           |
| **Tabs**         | `Tabs`           | Underline style for page-level tabs. Pill style for in-card filter tabs.                                                                                                |
| **DataTable**    | `Table` + custom | Sorting, filtering, pagination. Column visibility toggle. Bulk actions toolbar.                                                                                         |
| **Skeleton**     | `Skeleton`       | Used for all loading states. Match layout dimensions of real content.                                                                                                   |
| **Avatar**       | `Avatar`         | Initials fallback. Size: 32px (sm), 40px (md), 64px (lg).                                                                                                               |
| **Breadcrumb**   | `Breadcrumb`     | Show on all detail pages. Pattern: Module > List > Detail.                                                                                                              |

### 2.2 Custom Composite Components

These are project-specific components built from shadcn/ui primitives:

| Component           | Description                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **KPICard**         | Card with: icon (left), metric label (muted), large number (heading-2 + tabular-nums), optional trend indicator (↑↓ with color). |
| **StatusBadge**     | Badge that maps entity status enums to colors: PAID→green, PENDING→amber, OVERDUE→red, PARTIAL→amber, OPEN→blue, etc.            |
| **CurrencyDisplay** | Formatted monetary display: `€ 1.234,56` (Portuguese locale). Uses mono font + tabular-nums. Right-aligned in tables.            |
| **EmptyState**      | Centered illustration/icon + heading + description + optional CTA button. Used when lists/tables have no data.                   |
| **PageHeader**      | Page title (h1) + optional description + right-aligned action buttons. Consistent across all pages.                              |
| **FilterBar**       | Horizontal bar with filter dropdowns, search input, and reset button. Consistent across all listing pages.                       |
| **ConfirmDialog**   | Modal for destructive actions: icon + warning text + cancel/confirm buttons. Confirm button is `destructive` variant.            |

---

## 3. Base Layouts

### 3.1 Admin Layout

The admin layout uses a **sidebar + main content** pattern, which is the standard for dashboard applications and provides clear navigation hierarchy.

```
┌─────────────────────────────────────────────────────────┐
│ TopBar (h: 56px)                                        │
│ ┌──────┐  CondoGest           [PT/EN] [🔔] [Avatar ▾] │
│ │☰ Menu│                                                │
│ └──────┘                                                │
├────────────┬────────────────────────────────────────────┤
│ Sidebar    │ Main Content                               │
│ (w: 256px) │                                            │
│            │ ┌─ Breadcrumb ──────────────────────────┐  │
│ 🏠 Dashboard│ │ Module > Page                         │  │
│            │ └───────────────────────────────────────┘  │
│ 📊 Financial│                                           │
│   Fees     │ ┌─ PageHeader ──────────────────────────┐  │
│   Payments │ │ Page Title            [+ Action Btn]  │  │
│   Expenses │ └───────────────────────────────────────┘  │
│   Reports  │                                            │
│            │ ┌─ Content Area ────────────────────────┐  │
│ 🏢 Units    │ │                                       │  │
│ 👥 Owners   │ │  (page-specific content)              │  │
│            │ │                                       │  │
│ 📢 Announce.│ │                                       │  │
│ 🎫 Tickets  │ │                                       │  │
│            │ │                                       │  │
│ ──────────│ │                                       │  │
│ ⚙️ Settings │ │                                       │  │
│            │ └───────────────────────────────────────┘  │
├────────────┴────────────────────────────────────────────┤
```

**Sidebar behavior:**

- **Desktop (≥1024px):** Sidebar always visible, 256px wide. Main content takes remaining width.
- **Tablet (768–1023px):** Sidebar collapsed to icon-only mode (64px wide). Hover/click expands overlay. Main content fills remaining width.
- **Mobile (<768px):** Sidebar hidden. Hamburger menu (☰) in TopBar opens sidebar as full-height overlay with backdrop. Closes on navigation or backdrop click.

**Sidebar navigation structure:**

```
Dashboard                     (icon: LayoutDashboard)
─────────────
Financial                     (section label, no link)
  ├─ Fees                     (icon: Receipt)
  ├─ Payments                 (icon: CreditCard)
  ├─ Expenses                 (icon: TrendingDown)
  └─ Reports                  (icon: BarChart3)
─────────────
Management                    (section label)
  ├─ Units                    (icon: Building2)
  └─ Owners                   (icon: Users)
─────────────
Communication                 (section label)
  ├─ Announcements            (icon: Megaphone)
  └─ Tickets                  (icon: TicketIcon)
─────────────
Settings                      (icon: Settings, bottom-pinned)
```

**Active state:** Primary navy background (`--primary`) with white text. Left 3px accent border. Nested items indent 16px.

**TopBar (56px height):**

- Left: Hamburger (mobile/tablet) or App logo/name
- Right: Language toggle (PT/EN flag icons), Notification bell (with unread count badge), User avatar dropdown (Profile, Logout)

### 3.2 Owner Portal Layout

The owner portal uses a **simpler top-nav + content** pattern, because owners have far fewer navigation options and the interface should feel lighter and less complex than the admin panel.

```
┌─────────────────────────────────────────────────────────┐
│ TopBar (h: 56px)                                        │
│ CondoGest                                               │
│ [Dashboard] [Payments] [Announcements] [Tickets]        │
│                               [PT/EN] [🔔] [Avatar ▾] │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ┌─ Content Area (max-width: 1200px, centered) ──────┐ │
│  │                                                     │ │
│  │  ┌─ PageHeader ─────────────────────────────────┐  │ │
│  │  │ Page Title                                    │  │ │
│  │  └──────────────────────────────────────────────┘  │ │
│  │                                                     │ │
│  │  (page-specific content)                            │ │
│  │                                                     │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                         │
├─────────────────────────────────────────────────────────┤
│ Footer: © 2026 CondoGest  |  Help  |  Privacy          │
└─────────────────────────────────────────────────────────┘
```

**Navigation behavior:**

- **Desktop (≥768px):** Horizontal nav links in TopBar.
- **Mobile (<768px):** Hamburger menu opens dropdown with nav links.

**Portal nav items:**

```
Dashboard       (icon: Home)       — Personal financial summary
Payments        (icon: CreditCard) — Payment history + receipts
Announcements   (icon: Megaphone)  — Announcement feed
Tickets         (icon: TicketIcon) — My issues
```

Profile/settings accessible via avatar dropdown menu (not in main nav — used infrequently).

**Rationale for separate layouts:** Admin and owner are fundamentally different user types with different mental models. Admins need power-user navigation (sidebar with deep hierarchy). Owners need simplicity (flat horizontal nav, fewer options, more whitespace). Using distinct layouts makes each role's experience optimal rather than forcing a compromise.

### 3.3 Authentication Pages

Authentication uses a **centered card** layout — clean and focused.

```
┌─────────────────────────────────────────────────────────┐
│                                                         │
│              ┌─────────────────────────┐                │
│              │                         │                │
│              │     🏢 CondoGest        │                │
│              │                         │                │
│              │  ┌───────────────────┐  │                │
│              │  │ Email             │  │                │
│              │  └───────────────────┘  │                │
│              │                         │                │
│              │  [Send Magic Link    ]  │                │
│              │                         │                │
│              │  Check your email for   │                │
│              │  a login link.          │                │
│              │                         │                │
│              └─────────────────────────┘                │
│                                                         │
│              [PT] [EN]                                  │
└─────────────────────────────────────────────────────────┘
```

- Card max-width: 400px, centered vertically and horizontally
- Background: subtle gradient or light pattern (not plain white — differentiate from app)
- Language toggle below the card
- States: default → loading (spinner on button) → success ("Check your email") → error (inline message)

---

## 4. Responsive Breakpoints

| Breakpoint    | Name                 | Behavior                                                                       |
| ------------- | -------------------- | ------------------------------------------------------------------------------ |
| `< 640px`     | `sm` (mobile)        | Single column. Stacked cards. Full-width inputs. Bottom sheet modals.          |
| `640–767px`   | `md` (large mobile)  | Slightly wider cards. Still single column for data tables (horizontal scroll). |
| `768–1023px`  | `lg` (tablet)        | Two-column grids for dashboard cards. Collapsed sidebar (admin).               |
| `1024–1279px` | `xl` (desktop)       | Full sidebar visible (admin). Three-column dashboard grids.                    |
| `≥ 1280px`    | `2xl` (wide desktop) | Max-width container (1280px). Comfortable data table widths.                   |

**Mobile-first approach:** All layouts are designed mobile-first and expand at breakpoints. Tables on mobile use horizontal scroll with sticky first column (identifier/name).

---

## 5. Interaction Patterns

### 5.1 Navigation & Wayfinding

- **Breadcrumbs** on all pages beyond the dashboard. Pattern: `Module > Listing > Detail`.
- **Active sidebar item** highlighted with primary color + left accent border.
- **Page transitions:** No full-page reloads (Next.js App Router handles this). Use loading skeletons during server component loading.

### 5.2 Forms

- **Inline validation:** Validate on blur for individual fields, on submit for the full form.
- **Error display:** Red border on field + error message below the field (not just at the top of the form).
- **Required fields:** Asterisk (\*) after label. All optional fields marked "(optional)".
- **Submit button:** Right-aligned in form footer. Disabled while submitting (with spinner). Re-enabled on error.
- **Cancel:** Left of submit. Returns to previous page. If form has unsaved changes, show confirmation dialog.

### 5.3 Data Tables

- **Default sort:** Most recent first (by date/created_at).
- **Pagination:** 20 items per page. Bottom pagination with page numbers + prev/next.
- **Empty state:** Centered illustration + "No [items] found" + CTA to create first item.
- **Loading state:** Skeleton rows matching table structure.
- **Row actions:** Kebab menu (⋮) on each row with contextual actions (View, Edit, Delete).
- **Bulk actions:** Checkbox on each row. When items selected, floating action bar appears above table.

### 5.4 Destructive Actions

- **Single-step confirmation:** For non-critical deletes (e.g., delete draft announcement), confirm dialog.
- **Two-step confirmation:** For critical operations (e.g., deactivate unit, delete payment), type entity name to confirm.
- **Undo where possible:** Soft deletes for most entities. Toast with "Undo" link for 10 seconds.

### 5.5 Feedback & Loading

- **Toast notifications:** For action results (success, error). Bottom-right. Auto-dismiss for success (5s), persistent for errors.
- **Loading skeletons:** For all server-loaded content. Match the exact layout dimensions.
- **Optimistic updates:** For quick mutations (e.g., status change), update UI immediately and revert on error.
- **Progress indicators:** For file uploads, show progress bar.

---

## 6. Accessibility Notes

### 6.1 Minimum Requirements

- **Contrast:** All text meets WCAG AA (4.5:1 for normal text, 3:1 for large text). The chosen palette has been verified.
- **Focus indicators:** 2px ring (`--ring` color) on all interactive elements. Visible on both light and dark backgrounds.
- **Keyboard navigation:** All actions reachable via keyboard. Tab order follows visual order. Escape closes modals/dropdowns.
- **ARIA labels:** All icon-only buttons have `aria-label`. Form inputs linked to labels. Status badges include `role="status"`.
- **Screen reader:** Page titles update on navigation. Dynamic content changes announced with `aria-live="polite"`.
- **Touch targets:** Minimum 44x44px for all interactive elements on mobile.

### 6.2 Specific Considerations

- **Financial tables:** Use `<th scope="col">` for column headers. Monetary values in a consistent format with `aria-label` spelling out the full amount.
- **Status badges:** Color is NOT the only indicator — include text label and/or icon.
- **Language toggle:** Announce language change to screen readers.

---

## 7. Internationalization (i18n) Design Considerations

- **Text expansion:** Portuguese text is ~20-30% longer than English. All layouts must accommodate this without breaking.
- **Number format:** Portuguese locale uses `,` for decimal and `.` for thousands: `€ 1.234,56`.
- **Date format:** Portuguese: `dd/mm/yyyy`. English: `mm/dd/yyyy` or ISO.
- **Currency:** Always `€` prefix with space: `€ 150,00`.
- **RTL:** Not required for PT/EN, but layout should not hard-code LTR assumptions.

### 7.1 Locale-aware internal navigation

All internal navigation inside `app/[locale]/` must go through `Link`, `useRouter`, and `redirect` exported from `src/navigation.ts` (next-intl's `createNavigation`), using **locale-free hrefs** (e.g. `href="/financial/budgets"`, not ``href={`/${locale}/financial/budgets`}``). These wrappers read the active locale from routing context and prefix it automatically — a plain `next/link`/`next/navigation` call with a hand-built `/${locale}/...` href is the one recurring way this app ships a navigation link with no locale prefix (the bug class #258 fixed). This is a convention, not a new visual pattern — no layout, spacing, or styling changes; links continue to render and behave exactly as before.

Out of scope: hrefs passed to `revalidatePath`, and absolute URLs built for emails or magic links (e.g. in `services/email.service.ts`, auth templates). Those must keep the locale segment explicit and are not part of this convention — do not route them through `src/navigation.ts`.

---

## 8. Dark Mode

**V1 decision: Light mode only.**

The design tokens are structured to support dark mode in the future (HSL values can be swapped), but V1 ships with light mode only. This reduces scope while keeping the option open.

---

## Open Questions

1. **Logo/Branding:** Does a CondoGest logo exist, or should we use text-only branding for V1? → _Recommendation: Text-only with the building icon (Building2 from Lucide) for V1. Logo can be added later._
2. **Notification system:** Real-time notifications (WebSocket) or poll-based? → _[Tech question for Senior Dev — affects notification bell behavior]_
3. **Sidebar collapse memory:** Should collapsed/expanded sidebar state persist across sessions (localStorage)? → _Recommendation: Yes, store in localStorage._
4. **Owner portal — condominium name display:** Should the condo name/address appear in the portal header, or just "CondoGest"? → _Recommendation: Show condominium name — builds trust and context._

---

## Design Token Implementation Reference

For the Senior Developer — map these tokens in `tailwind.config.ts`:

```
// shadcn/ui theme extension in globals.css
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222 47% 11%;
    --primary: 222 47% 31%;
    --primary-foreground: 210 40% 98%;
    --secondary: 210 40% 96%;
    --secondary-foreground: 222 47% 11%;
    --accent: 199 89% 48%;
    --accent-foreground: 210 40% 98%;
    --destructive: 0 84% 60%;
    --destructive-foreground: 210 40% 98%;
    --muted: 210 40% 96%;
    --muted-foreground: 215 16% 47%;
    --card: 0 0% 100%;
    --card-foreground: 222 47% 11%;
    --border: 214 32% 91%;
    --input: 214 32% 91%;
    --ring: 222 47% 31%;
    --radius: 0.5rem;
  }
}
```
