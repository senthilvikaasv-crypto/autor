# Steward — Personal Chief of Staff AI Agent

> **Homingo Hack Days 2026 — Problem Statement A3: "A Personal Staff for Everyone"**

Steward is an autonomous personal operations agent that triages your inbox, detects calendar conflicts, chases overdue refunds, fills out repetitive forms from an encrypted Personal Vault, and pays bills through sandboxed financial guardrails—without ever leaking raw PII to an LLM or spending money without explicit human approval.

---

## Problem & Solution Narrative

**The Problem:** Everyday personal admin—chasing flight refunds, catching overdue utility bills before late penalties, resolving clinic reschedules against work meetings, and re-typing Aadhaar/PAN/address details into PDFs—wastes hours every week. Yet handing raw inbox access and a credit card to an unconstrained AI agent is unsafe.

**The Steward Solution:**
1. **Privacy Shield (`lib/privacy.ts`)**: Every inbound email and chat prompt is scrubbed before LLM inference. Credit cards, bank accounts, PAN/Aadhaar/SSN IDs, and phone numbers are tokenized (`[REDACTED_CARD_1]`, `[REDACTED_ID_1]`, etc.) with live counters displayed in the UI.
2. **AES-256-GCM Personal Vault (`lib/vault.ts` + `lib/crypto.ts`)**: Personal form-fill attributes are encrypted at rest using Node `crypto` AES-256-GCM and decrypted strictly in-memory only when populating a human-approved form preview.
3. **Tiered Human-in-the-Loop Trust System (`lib/agent.ts` + `lib/guardrails.ts`)**:
   - **Tier 0 (Auto):** `read_inbox_emails`, `check_calendar_availability`
   - **Tier 1 (1-Click Approval + Editable Preview):** `create_calendar_event`, `draft_and_send_refund_email`, `autofill_form`
   - **Tier 2 (2-Step Financial Guardrail):** `pay_bill` — enforces per-transaction caps, monthly budget caps, blocked domain quarantine, and explicit payee + amount verification.
4. **Dual Mode Architecture**: Instant **Demo Sandbox** (zero OAuth required) plus **Live Google Mode** (`googleapis` OAuth 2.0 for real Gmail & Google Calendar) and **Stripe Test Mode** with built-in Mock Payment Gateway fallback.

---

## System Architecture

```mermaid
flowchart LR
    U[User / Executive Dashboard] -->|1. Triage or Chat Command| API[Next.js 15 App Router API]
    API -->|2. Fetch Inbox & Calendar| SRC{Mode Toggle}
    SRC -->|Demo Sandbox| DB[(SQLite via Prisma)]
    SRC -->|Live Google Mode| GAPI[Google Gmail & Calendar APIs]
    API -->|3. Scrub PII| PS[Privacy Shield Middleware]
    PS -->|Tokenized Context + Tool Schemas| LLM[Gemini 2.5 Flash / Agent Engine]
    LLM -->|Tier 0 Auto Reads| PS
    LLM -->|Tier 1 & 2 Proposals| GR[Guardrails & Trust Engine]
    GR -->|Blocked Domain / Over Cap| AL[(Immutable Audit Log)]
    GR -->|Pending Approval Card| U
    U -->|Approve & Edit / 2-Step Verify| EXEC[Execution Layer]
    EXEC -->|Decrypt On-Demand| VAULT[(AES-256-GCM Personal Vault)]
    EXEC -->|Bill Pay| PAY[Stripe Test / Mock Gateway]
    EXEC -->|Email / Event| SRC
    EXEC -->|Record Receipt| AL
```

---

## 3-Step Local Setup

1. **Install dependencies & initialize SQLite database:**
   ```bash
   cp .env.example .env
   npm install
   npx prisma db push
   ```
2. **Start the development server:**
   ```bash
   npm run dev
   ```
3. **Open [http://localhost:3000](http://localhost:3000)** — Steward starts in **Demo Sandbox** mode with zero configuration needed.

---

## Environment Variables (`.env.example`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | `"file:./dev.db"` | Prisma SQLite database connection string (swap to Postgres/Supabase for prod) |
| `GEMINI_API_KEY` | Optional | `""` | Enables live `@google/genai` tool-calling inference; falls back cleanly to local deterministic agent engine if unset |
| `GEMINI_MODEL` | Optional | `"gemini-2.5-flash"` | Gemini model identifier |
| `VAULT_ENCRYPTION_KEY` | Recommended | Dev fallback key | Secret used to derive the 256-bit key for AES-256-GCM Personal Vault & OAuth token encryption |
| `GOOGLE_CLIENT_ID` | Optional | `""` | Google Cloud OAuth 2.0 Client ID for Live Google Mode |
| `GOOGLE_CLIENT_SECRET` | Optional | `""` | Google Cloud OAuth 2.0 Client Secret for Live Google Mode |
| `GOOGLE_REDIRECT_URI` | Optional | `http://localhost:3000/api/auth/google/callback` | OAuth callback URL |
| `STRIPE_SECRET_KEY` | Optional | `""` | Stripe Test Mode secret key (`sk_test_...`); falls back to realistic Mock Payment Gateway if unset |
| `NEXT_PUBLIC_APP_URL` | Optional | `http://localhost:3000` | Base URL for OAuth redirects |

---

## 3-Minute Hackathon Demo Script

1. **Reset & Morning Triage:** Click **Reset Demo Data** (top bar) and then **Run Morning Triage**. Observe the **Privacy Shield Active** badge increment as card numbers, bank account numbers, PAN IDs, and phone numbers are masked, while a suspicious `urgent-wire-verify.net` email is quarantined automatically.
2. **Inspect Privacy Shield & Conflict Detection:** Open **Inspect Redacted Context** on any card to verify tokens like `[REDACTED_CARD_1]`. Note how Steward detected the 11:00 AM calendar overlap with *Q4 Product Architecture Sync* and proposed the open 3:30 PM dental slot.
3. **Edit & Approve Refund Chase (Tier 1):** Review the ₹6,800 IndiGo Flight `6E-214` refund draft, optionally tweak the message body, and click **Approve & Execute**. Watch **Money Protected / Recovered** and **Tasks Handled** update live.
4. **Two-Step Bill Pay Guardrail (Tier 2):** On the ₹3,450 BESCOM electricity bill card, click **Review & Verify Payment (Step 1/2)**, verify payee & amount, check the authorization box, and click **Confirm & Execute Payment** to receive a gateway transaction receipt.
5. **Chat Command, Vault & Audit Trail:** Run *"Chase my flight refund and find a 30-min slot for the dentist tomorrow afternoon"* in the Command Bar, visit **Personal Vault** to test AES-256-GCM masking/unlocking, adjust caps in **Guardrails & Budget**, and export the **Audit Log** as JSON.
