# Design Spec — Expense Management (Epic 5)

> **Epic:** #19 — Expense Management
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System

---

## User goal

The administrator needs to record condominium expenses (maintenance, cleaning, insurance, etc.), attach supporting documents (receipts, invoices), and categorize them for financial reporting. This must be fast and practical — admins often register expenses immediately after receiving a supplier invoice.

---

## User flows

### Flow 1: Register a new expense
1. Admin navigates to **Financial > Expenses**
2. Clicks **"+ Add Expense"**
3. Fills form: category (dropdown), description, amount, date, supplier (optional), invoice number (optional)
4. Uploads attachment(s) — drag & drop or file picker
5. Submits → success toast → expense appears in listing

### Flow 2: Review and edit an expense
1. Admin clicks expense in listing → detail page
2. Reviews all fields and attachments (preview images, download PDFs)
3. Clicks "Edit" → form pre-filled → makes changes → saves

---

## Screen layouts

### Expense Listing Page

- **Route:** `/admin/financial/expenses`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Expenses                             [+ Add Expense] │
│ Track condominium spending                            │
└──────────────────────────────────────────────────────┘

┌─ KPI Cards ──────────────────────────────────────────┐
│ This Month     │ This Year      │ Top Category       │
│ € 2.340,00     │ € 18.500,00   │ 🔧 Maintenance     │
│ ↑ 8 expenses   │ 52 expenses    │ € 7.200,00 (39%)   │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Category ▾]  [Supplier ▾]  [📅 Range]│
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ Date     │ Category     │ Description      │ Amount   │ 📎│ ⋮│
│──────────┼──────────────┼──────────────────┼──────────┼───┼──│
│ 20/03/26 │ 🔧 Maint.    │ Plumbing repair  │ €350,00  │ 2 │ ⋮│
│ 18/03/26 │ 🧹 Cleaning  │ Monthly cleaning │ €200,00  │ 1 │ ⋮│
│ 15/03/26 │ ⚡ Utilities  │ Electricity Mar  │ €180,00  │ 1 │ ⋮│
│ 10/03/26 │ 🛗 Elevator   │ Annual service   │ €450,00  │ 3 │ ⋮│
├──────────────────────────────────────────────────────┤
│ Showing 1-20 of 52    [< 1 2 3 >]                   │
└──────────────────────────────────────────────────────┘
```

**Category icons and colors:**

| Category | Icon | Color |
|---|---|---|
| Maintenance | `Wrench` | `--status-warning` (amber) |
| Cleaning | `Sparkles` | `--accent` (blue) |
| Insurance | `Shield` | `--primary` (navy) |
| Elevator | `ArrowUpDown` | `--muted-foreground` (gray) |
| Utilities | `Zap` | `--status-warning` (amber) |
| Administration | `Briefcase` | `--primary` (navy) |
| Other | `MoreHorizontal` | `--muted-foreground` (gray) |

**📎 column:** Attachment count. Clickable — opens quick preview.

### Expense Create/Edit Form

- **Route:** `/admin/financial/expenses/new` (or modal)

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Add Expense                                           │
└──────────────────────────────────────────────────────┘

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  Category *       [Maintenance         ▾]             │
│                                                       │
│  Description *    [Plumbing repair in common area___] │
│                                                       │
│  Amount *         [€ 350,00____________]              │
│                                                       │
│  Date *           [📅 20/03/2026]                     │
│                                                       │
│  Supplier         [ABC Plumbing________]  (optional)  │
│                                                       │
│  Invoice Number   [INV-2026-123________]  (optional)  │
│                                                       │
│  ┌─ Attachments ─────────────────────────────────┐   │
│  │                                                │   │
│  │   ┌─────┐  ┌─────┐                            │   │
│  │   │ 📄  │  │ 🖼️  │  [+ Add more]              │   │
│  │   │inv. │  │photo│                             │   │
│  │   │ ✕   │  │ ✕   │                             │   │
│  │   └─────┘  └─────┘                            │   │
│  │                                                │   │
│  │   Drop files here or click to upload           │   │
│  │   PDF, JPG, PNG up to 10MB each                │   │
│  │                                                │   │
│  └────────────────────────────────────────────────┘   │
│                                                       │
│                         [Cancel]  [Save Expense]      │
└──────────────────────────────────────────────────────┘
```

**File upload UX:**
- Drag & drop zone with dashed border — expands/highlights on drag over
- Click to open file picker
- Uploaded files shown as thumbnails (images) or file icon + name (PDFs)
- Each file has a remove button (✕)
- Upload progress bar shown per file during upload
- Accepted types: PDF, JPG, PNG, WEBP
- Max file size: 10MB per file (configurable)
- Max files per expense: 10

**States:**
- **Uploading:** Progress bar per file, submit button disabled
- **Upload error:** Red border on failed file, retry button, error message
- **No attachments:** Empty drop zone (valid — attachments are optional)

### Expense Detail Page

- **Route:** `/admin/financial/expenses/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────┐
│ Financial > Expenses > Plumbing repair                │
└──────────────────────────────────────────────────────┘

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  🔧 Maintenance                        [Edit] [Delete]│
│                                                       │
│  Description:  Plumbing repair in common area         │
│  Amount:       € 350,00                               │
│  Date:         20/03/2026                             │
│  Supplier:     ABC Plumbing                           │
│  Invoice:      INV-2026-123                           │
│  Registered:   Admin User, 20/03/2026 10:15           │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Attachments ────────────────────────────────────────┐
│                                                       │
│  ┌──────────────┐  ┌──────────────┐                  │
│  │              │  │              │                   │
│  │  [Invoice    │  │  [Photo of   │                   │
│  │   preview]   │  │   repair]    │                   │
│  │              │  │              │                   │
│  │ invoice.pdf  │  │ photo.jpg    │                   │
│  │ [Download]   │  │ [Download]   │                   │
│  └──────────────┘  └──────────────┘                  │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Attachment preview:**
- Images: Thumbnail preview, click to open lightbox (full-size view)
- PDFs: PDF icon with filename, click to open in new tab or download
- Grid layout: 2-3 columns on desktop, 1 column on mobile

---

## Design tokens / references

- Category badges: Icon + text, colored backgrounds matching category table above
- Attachment thumbnails: `--radius-md` border radius, `--shadow-sm` shadow, hover: `--shadow-md`
- Drop zone: Dashed 2px `--border` border, `--secondary` background, active state: `--accent` border

---

## Accessibility notes

- File upload drop zone has `role="button"` and keyboard activation (Enter/Space)
- Uploaded files list uses `role="list"` with each file as `role="listitem"`
- Remove file button labeled: "Remove [filename]"
- Progress bar has `role="progressbar"` with percentage
- Category dropdown uses proper `aria-label`
- Image lightbox traps focus and closes with Escape

---

## Open questions

1. **Expense deletion:** Soft delete or hard delete? → *Recommendation: Soft delete with confirmation dialog. Deleted expenses hidden from listing but retained in database for audit.*
2. **Duplicate detection:** Should we warn if an expense with the same amount/date/supplier already exists? → *Recommendation: Yes — show a non-blocking warning: "A similar expense was recorded on [date]. Continue anyway?" Saves the admin from accidental duplicates.*
3. **Receipt OCR:** The spec mentions future OCR. Should we leave a placeholder in the UI? → *Recommendation: No placeholder in V1. The file upload area is sufficient. OCR can be added as a post-upload enhancement without changing the form layout.*
