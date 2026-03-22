# Design Spec — Email System & Templates (Epic 7)

> **Epic:** #21 — Email System & Templates
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 4 Payments

---

## User goal

Unit owners receive professional, clear, bilingual emails for all important events (receipts, reminders, announcements, ticket updates). The administrator can trust that the system sends the right email at the right time. All emails reinforce the CondoGest brand and are readable on any device.

---

## Email Design System

### Master Template Structure

All emails share a common structure:

```
┌─────────────────────────────────────────────────────┐
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ HEADER                                        │   │
│  │ 🏢 CondoGest                                  │   │
│  │ [Condominium Name]                            │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ BODY                                          │   │
│  │                                               │   │
│  │ [Email-specific content]                      │   │
│  │                                               │   │
│  │ [Primary CTA Button]                          │   │
│  │                                               │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ FOOTER                                        │   │
│  │ © 2026 [Condominium Name]                     │   │
│  │ [Address]                                     │   │
│  │ This is an automated message from CondoGest   │   │
│  │ Manage notification preferences                │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
└─────────────────────────────────────────────────────┘
```

### Email Design Tokens

| Token | Value | Notes |
|---|---|---|
| Max width | 600px | Standard email width |
| Background | `#F8FAFC` | Light gray outer background |
| Card background | `#FFFFFF` | White content area |
| Header background | `#2A3F6F` | Primary navy |
| Header text | `#FFFFFF` | White on navy |
| Body text | `#0F172A` | Dark foreground |
| Muted text | `#64748B` | Secondary text, footer |
| CTA button | `#2A3F6F` bg, `#FFFFFF` text | Primary action |
| Link color | `#0EA5E9` | Accent blue |
| Border | `#E2E8F0` | Dividers |
| Font | System font stack | `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` |
| Body font size | 16px | |
| Small text | 14px | Captions, footer |

**Rationale:** Email clients have limited CSS support. We use system fonts (no web fonts), table-based layouts, and inline styles. Colors match the app palette for brand consistency.

---

## Email Templates

### 1. Payment Receipt

**Trigger:** After payment registration
**Recipient:** Unit owner
**Attachment:** PDF receipt

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,                           (or "Hello João,")

  O seu pagamento foi registado com sucesso.
  (Your payment has been successfully registered.)

  ┌────────────────────────────────────────────────┐
  │ Recibo / Receipt:    REC-2026-047              │
  │ Valor / Amount:      € 900,00                  │
  │ Método / Method:     Transferência Bancária     │
  │ Data / Date:         22 de março de 2026        │
  │                                                 │
  │ Quotas pagas / Fees covered:                    │
  │ • Quota Ordinária — Março 2026    € 450,00      │
  │ • Quota Ordinária — Abril 2026    € 450,00      │
  └────────────────────────────────────────────────┘

  O recibo em PDF encontra-se em anexo.
  (The PDF receipt is attached.)

        [Ver no Portal / View in Portal]

┌─ Footer ─────────────────────────────────────────────┐
│  © 2026 [Condominium Name] • [Address]                │
│  Mensagem automática do CondoGest                     │
└──────────────────────────────────────────────────────┘
```

### 2. Payment Reminder (Overdue)

**Trigger:** Cron job (overdue-reminders)
**Recipient:** Unit owner with overdue charges
**Tone:** Firm but respectful

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,

  Tem pagamentos pendentes no condomínio.
  (You have outstanding payments.)

  ┌─────────────────────────────────────────────────┐
  │ ⚠️ Valores em atraso / Overdue amounts            │
  │                                                  │
  │ • Quota Ordinária Mar 2026  € 450,00  (12 dias) │
  │ • Quota Ordinária Fev 2026  € 450,00  (42 dias) │
  │                             ─────────            │
  │   Total em atraso:          € 900,00             │
  └─────────────────────────────────────────────────┘

  Por favor regularize os pagamentos em atraso.
  (Please settle your outstanding payments.)

         [Ver detalhes / View Details]

┌─ Footer ─────────────────────────────────────────────┐
```

### 3. General Announcement

**Trigger:** Admin publishes announcement with "send email" toggled on
**Recipient:** All active owners

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  [TYPE BADGE: ⚠️ AVISO / WARNING]

  Manutenção do Elevador
  (Elevator Maintenance)

  ─────────────────────────────────────

  O elevador estará indisponível no dia 25 de março,
  das 9:00 às 17:00, para manutenção anual.

  (The elevator will be unavailable on March 25th,
  from 9:00 to 17:00, for annual maintenance.)

  ─────────────────────────────────────

        [Ver no Portal / View in Portal]

┌─ Footer ─────────────────────────────────────────────┐
```

**Type badge styling:**
- INFO: Blue background, ℹ️ icon
- WARNING: Amber background, ⚠️ icon
- URGENT: Red background, 🚨 icon
- MAINTENANCE: Gray background, 🔧 icon

### 4. New Ticket Notification (to Admin)

**Trigger:** Owner creates a new ticket
**Recipient:** Administrator

```
  Nova ocorrência reportada por João Silva (Fração A)
  (New issue reported by João Silva (Unit A))

  ┌────────────────────────────────────────────────┐
  │ Título:      Fuga de água no hall               │
  │ Categoria:   Canalização                        │
  │ Prioridade:  🔴 Alta                            │
  │ Data:        22/03/2026                         │
  └────────────────────────────────────────────────┘

         [Ver Ocorrência / View Ticket]
```

### 5. Ticket Status Update (to Owner)

**Trigger:** Admin changes ticket status
**Recipient:** Ticket reporter

```
  A sua ocorrência foi atualizada.
  (Your issue has been updated.)

  ┌────────────────────────────────────────────────┐
  │ "Fuga de água no hall"                          │
  │                                                 │
  │ Estado anterior:  🟡 Aberto                     │
  │ Novo estado:      🔵 Em Progresso               │
  │                                                 │
  │ Comentário do administrador:                    │
  │ "O canalizador virá amanhã às 10:00."           │
  └────────────────────────────────────────────────┘

         [Ver Ocorrência / View Ticket]
```

### 6. Welcome / Account Activation

**Trigger:** Admin invites a new user
**Recipient:** New user
**Contains:** Magic link for first login

```
  Bem-vindo ao CondoGest!
  (Welcome to CondoGest!)

  Olá João,

  Foi registado como proprietário da Fração A no
  condomínio [Condominium Name].

  (You have been registered as the owner of Unit A
  at [Condominium Name].)

  Para aceder ao portal, clique no botão abaixo:
  (To access the portal, click the button below:)

        [Aceder ao Portal / Access Portal]

  Este link expira em 24 horas.
  (This link expires in 24 hours.)
```

### 7. Monthly Summary (to Admin)

**Trigger:** Cron job (monthly-summary), beginning of month
**Recipient:** Administrator

```
  Resumo Mensal — Março 2026
  (Monthly Summary — March 2026)

  ┌────────────────────────────────────────────────┐
  │ 💰 Receitas        € 9.200,00                  │
  │ 💸 Despesas        € 3.400,00                   │
  │ 📊 Saldo           € 5.800,00                   │
  │                                                 │
  │ ✅ Quotas pagas    72% (26 de 36)               │
  │ ⏳ Pendentes       5 quotas (€ 2.100)           │
  │ 🔴 Em atraso       5 quotas (€ 1.500)           │
  │                                                 │
  │ 🎫 Ocorrências     4 abertas, 2 resolvidas      │
  │ 💰 Fundo reserva  € 8.450,00 (✅ acima 10%)     │
  └────────────────────────────────────────────────┘

        [Ver Dashboard / View Dashboard]
```

---

## Email Preview (Admin Feature)

Admins can preview how emails look before the system sends them:

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Email Templates                                       │
│ Preview automated email templates                     │
└──────────────────────────────────────────────────────┘

┌─ Template Selector ──────────────────────────────────┐
│ [Payment Receipt ▾]    Language: [PT ▾]              │
└──────────────────────────────────────────────────────┘

┌─ Preview ────────────────────────────────────────────┐
│ ┌──────────────────────────────────────────────┐     │
│ │ (Rendered email preview with sample data)    │     │
│ └──────────────────────────────────────────────┘     │
│                                                       │
│ 📱 [Mobile] [Desktop] 💻   ← responsive preview toggle│
└──────────────────────────────────────────────────────┘
```

---

## Accessibility notes

- All emails use semantic HTML (`<h1>`, `<p>`, `<table>`) not just `<div>` styling
- CTA buttons have descriptive text (not just "Click here")
- Sufficient color contrast in all email templates (tested against email client dark modes)
- Alt text on all images/icons
- Links are underlined (not just color-differentiated)
- Footer includes unsubscribe/preferences link

---

## Open questions

1. **Bilingual approach:** Full bilingual in every email (PT + EN side by side) or send in recipient's preferred language? → *Recommendation: Send in recipient's preferred language (from user.locale field). Simpler, cleaner, and respects the user's choice. Bilingual only for the welcome email (since we don't know preference yet).*
2. **Email sending domain:** Which domain for the "from" address? → *[Tech question for Senior Dev — affects Resend setup]*
3. **Retry policy:** How many retries on failed email delivery? → *[Tech question for Senior Dev]* *UX note: Admin should see delivery status in the email log (Sent, Failed, Retrying).*
