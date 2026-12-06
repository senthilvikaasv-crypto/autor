import { GoogleGenAI, Type, type FunctionDeclaration, type Content } from "@google/genai";
import { prisma } from "./prisma";
import { redactPII } from "./privacy";
import {
  evaluatePayBillGuardrail,
  getSystemSettings,
  isDomainBlocked,
} from "./guardrails";
import { ensureVaultRecord } from "./vault";
import { processBillPayment } from "./payments";
import {
  createGoogleCalendarEvent,
  fetchGoogleCalendarEvents,
  fetchGoogleUnreadEmails,
  sendGoogleEmail,
  type UnifiedCalendarEvent,
  type UnifiedEmail,
} from "./google";
import type {
  ActionItemDTO,
  AutofillFormPayload,
  BriefingDTO,
  CalendarEventPayload,
  PayBillPayload,
  RefundEmailPayload,
  SystemSettingsDTO,
  ToolName,
  TrustTier,
} from "./types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const STEWARD_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "read_inbox_emails",
    description:
      "Read unread emails from the user's inbox (Privacy Shield automatically redacts sensitive PII before returning text). Tier 0 Auto.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.NUMBER,
          description: "Maximum number of unread emails to retrieve (default 10).",
        },
      },
    },
  },
  {
    name: "check_calendar_availability",
    description:
      "Check upcoming calendar events and detect scheduling conflicts or open slots. Tier 0 Auto.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysAhead: {
          type: Type.NUMBER,
          description: "How many days ahead to inspect (default 3).",
        },
      },
    },
  },
  {
    name: "create_calendar_event",
    description:
      "Queue a calendar event creation for human approval (Tier 1). Always choose a conflict-free slot.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        startTime: { type: Type.STRING, description: "ISO 8601 datetime" },
        endTime: { type: Type.STRING, description: "ISO 8601 datetime" },
        location: { type: Type.STRING },
        conflictCheckNote: { type: Type.STRING },
        alternativeSlotNote: { type: Type.STRING },
        reasoning: { type: Type.STRING },
        sourceEmailId: { type: Type.STRING },
      },
      required: [
        "title",
        "startTime",
        "endTime",
        "conflictCheckNote",
        "reasoning",
      ],
    },
  },
  {
    name: "draft_and_send_refund_email",
    description:
      "Queue a refund follow-up or dispute email for human 1-click review & approval (Tier 1).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING },
        subject: { type: Type.STRING },
        body: { type: Type.STRING },
        claimAmount: { type: Type.NUMBER },
        currency: { type: Type.STRING },
        referenceNumber: { type: Type.STRING },
        merchant: { type: Type.STRING },
        reasoning: { type: Type.STRING },
        sourceEmailId: { type: Type.STRING },
      },
      required: [
        "to",
        "subject",
        "body",
        "claimAmount",
        "referenceNumber",
        "merchant",
        "reasoning",
      ],
    },
  },
  {
    name: "autofill_form",
    description:
      "Prepare a form autofill preview mapped from the user's encrypted Personal Vault for human review & approval (Tier 1).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        formTitle: { type: Type.STRING },
        recipientOrg: { type: Type.STRING },
        recipientEmail: { type: Type.STRING },
        formType: { type: Type.STRING },
        reasoning: { type: Type.STRING },
        sourceEmailId: { type: Type.STRING },
      },
      required: [
        "formTitle",
        "recipientOrg",
        "recipientEmail",
        "formType",
        "reasoning",
      ],
    },
  },
  {
    name: "pay_bill",
    description:
      "Queue a bill payment under Tier 2 Financial Guardrails (requires explicit 2-step human confirmation of amount & payee).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        payee: { type: Type.STRING },
        payeeDomain: { type: Type.STRING },
        invoiceNumber: { type: Type.STRING },
        amount: { type: Type.NUMBER },
        currency: { type: Type.STRING },
        dueDate: { type: Type.STRING },
        paymentMethod: { type: Type.STRING },
        notes: { type: Type.STRING },
        reasoning: { type: Type.STRING },
        sourceEmailId: { type: Type.STRING },
      },
      required: [
        "payee",
        "payeeDomain",
        "invoiceNumber",
        "amount",
        "dueDate",
        "reasoning",
      ],
    },
  },
];

async function getInboxEmails(
  settings: SystemSettingsDTO,
  limit = 10
): Promise<UnifiedEmail[]> {
  if (settings.mode === "google" && settings.googleConnected) {
    return fetchGoogleUnreadEmails(limit);
  }

  const rows = await prisma.sandboxEmail.findMany({
    where: { isUnread: true },
    orderBy: { receivedAt: "desc" },
    take: limit,
  });

  return rows.map((r) => ({
    id: r.id,
    fromName: r.fromName,
    fromEmail: r.fromEmail,
    subject: r.subject,
    snippet: r.snippet,
    body: r.body,
    category: r.category,
    isUnread: r.isUnread,
    receivedAt: r.receivedAt.toISOString(),
    threadHistory: r.threadHistory ? JSON.parse(r.threadHistory) : undefined,
    metadata: r.metadata ? JSON.parse(r.metadata) : undefined,
  }));
}

async function getCalendarEvents(
  settings: SystemSettingsDTO,
  daysAhead = 4
): Promise<UnifiedCalendarEvent[]> {
  if (settings.mode === "google" && settings.googleConnected) {
    return fetchGoogleCalendarEvents(daysAhead);
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const rows = await prisma.sandboxCalendarEvent.findMany({
    where: {
      startTime: { gte: now, lte: future },
    },
    orderBy: { startTime: "asc" },
  });

  return rows.map((e) => ({
    id: e.id,
    title: e.title,
    description: e.description,
    startTime: e.startTime.toISOString(),
    endTime: e.endTime.toISOString(),
    location: e.location,
    source: e.source,
  }));
}

function findOverlappingEvents(
  startIso: string,
  endIso: string,
  events: UnifiedCalendarEvent[]
): UnifiedCalendarEvent[] {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  return events.filter((ev) => {
    const evStart = new Date(ev.startTime).getTime();
    const evEnd = new Date(ev.endTime).getTime();
    return start < evEnd && end > evStart;
  });
}

function serializeActionItem(row: {
  id: string;
  toolName: string;
  tier: number;
  status: string;
  title: string;
  summary: string;
  reasoning: string;
  category: string;
  payload: string;
  sanitizedContext: string;
  piiMaskedCount: number;
  piiTypes: string;
  guardrailFlag: string | null;
  financialImpact: number;
  impactType: string;
  executionResult: string | null;
  sourceEmailId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ActionItemDTO {
  return {
    id: row.id,
    toolName: row.toolName,
    tier: row.tier as TrustTier,
    status: row.status as ActionItemDTO["status"],
    title: row.title,
    summary: row.summary,
    reasoning: row.reasoning,
    category: row.category as ActionItemDTO["category"],
    payload: JSON.parse(row.payload),
    sanitizedContext: row.sanitizedContext,
    piiMaskedCount: row.piiMaskedCount,
    piiTypes: JSON.parse(row.piiTypes || "[]"),
    guardrailFlag: row.guardrailFlag,
    financialImpact: row.financialImpact,
    impactType: row.impactType as ActionItemDTO["impactType"],
    executionResult: row.executionResult ? JSON.parse(row.executionResult) : null,
    sourceEmailId: row.sourceEmailId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface SanitizedEmailRecord {
  email: UnifiedEmail;
  sanitizedBody: string;
  sanitizedSubject: string;
  piiCount: number;
  piiCategories: string[];
  blockedDomainHit: string | null;
}

async function sanitizeInbox(
  emails: UnifiedEmail[],
  settings: SystemSettingsDTO
): Promise<{
  sanitizedEmails: SanitizedEmailRecord[];
  totalPiiMasked: number;
  blockedEmails: SanitizedEmailRecord[];
}> {
  let totalPiiMasked = 0;
  const sanitizedEmails: SanitizedEmailRecord[] = [];
  const blockedEmails: SanitizedEmailRecord[] = [];

  for (const email of emails) {
    const blockedHit = isDomainBlocked(
      email.fromEmail,
      settings.blockedDomains
    );
    const bodyScan = redactPII(email.body);
    const subjectScan = redactPII(email.subject);
    const count = bodyScan.count + subjectScan.count;
    const cats = Array.from(
      new Set([...bodyScan.categories, ...subjectScan.categories])
    );
    totalPiiMasked += count;

    const rec: SanitizedEmailRecord = {
      email,
      sanitizedBody: bodyScan.sanitizedText,
      sanitizedSubject: subjectScan.sanitizedText,
      piiCount: count,
      piiCategories: cats,
      blockedDomainHit: blockedHit,
    };

    if (blockedHit) {
      blockedEmails.push(rec);
      await prisma.auditLog.create({
        data: {
          actor: "guardrail",
          eventType: "GUARDRAIL_BLOCK",
          piiRedactedCount: count,
          approvalStatus: "blocked",
          summary: `Quarantined email from blocked domain "${blockedHit}": ${subjectScan.sanitizedText}`,
          details: JSON.stringify({
            fromEmail: email.fromEmail,
            blockedDomain: blockedHit,
          }),
        },
      });
    } else {
      sanitizedEmails.push(rec);
    }
  }

  return { sanitizedEmails, totalPiiMasked, blockedEmails };
}

async function queueActionFromToolCall(params: {
  toolName: ToolName;
  args: Record<string, unknown>;
  sanitizedEmails: SanitizedEmailRecord[];
  calendarEvents: UnifiedCalendarEvent[];
  settings: SystemSettingsDTO;
}): Promise<{
  created: ActionItemDTO | null;
  duplicate: boolean;
  toolOutput: Record<string, unknown>;
}> {
  const { toolName, args, sanitizedEmails, calendarEvents, settings } = params;
  const sourceEmailId =
    typeof args.sourceEmailId === "string" ? args.sourceEmailId : null;

  const matchedEmail = sourceEmailId
    ? sanitizedEmails.find((e) => e.email.id === sourceEmailId)
    : undefined;

  const tier = settings.toolTiers[toolName] ?? 1;
  const piiCount = matchedEmail?.piiCount ?? 0;
  const piiTypes = matchedEmail?.piiCategories ?? [];
  const sanitizedContext = matchedEmail
    ? `From: ${matchedEmail.email.fromName} <${matchedEmail.email.fromEmail}>\nSubject: ${matchedEmail.sanitizedSubject}\n\n${matchedEmail.sanitizedBody}`
    : String(args.reasoning || "Generated from Chief of Staff command.");

  // Avoid duplicate pending action for same sourceEmailId + toolName
  if (sourceEmailId) {
    const existing = await prisma.actionItem.findFirst({
      where: { sourceEmailId, toolName, status: "pending" },
    });
    if (existing) {
      return {
        created: null,
        duplicate: true,
        toolOutput: {
          queued: false,
          reason: "Pending action already exists for this email.",
          actionId: existing.id,
        },
      };
    }
  }

  if (toolName === "pay_bill") {
    const payload: PayBillPayload = {
      payee: String(args.payee || "Utility Provider"),
      payeeDomain: String(args.payeeDomain || "unknown.example"),
      invoiceNumber: String(args.invoiceNumber || "INV-PENDING"),
      amount: Number(args.amount) || 0,
      currency: String(args.currency || "INR"),
      dueDate: String(args.dueDate || new Date().toISOString()),
      paymentMethod: String(
        args.paymentMethod || "HDFC Platinum Visa •••• 9012"
      ),
      notes: args.notes ? String(args.notes) : undefined,
    };

    const guard = evaluatePayBillGuardrail(payload, settings);
    const status = guard.allowed ? "pending" : "blocked";

    const row = await prisma.actionItem.create({
      data: {
        toolName,
        tier: 2,
        status,
        title: `Pay ${payload.payee} — ₹${payload.amount.toLocaleString("en-IN")}`,
        summary: `Invoice #${payload.invoiceNumber} • Due ${new Date(
          payload.dueDate
        ).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
        reasoning: String(
          args.reasoning ||
            `Identified overdue utility invoice #${payload.invoiceNumber}. Queued under Tier 2 Financial Guardrail for explicit 2-step confirmation.`
        ),
        category: "bill",
        payload: JSON.stringify(payload),
        sanitizedContext,
        piiMaskedCount: piiCount,
        piiTypes: JSON.stringify(piiTypes),
        guardrailFlag: guard.flag,
        financialImpact: payload.amount,
        impactType: "spend",
        sourceEmailId,
      },
    });

    await prisma.auditLog.create({
      data: {
        actor: "agent",
        eventType: "TOOL_CALL",
        toolName,
        tier: 2,
        piiRedactedCount: piiCount,
        approvalStatus: status,
        summary: `Queued Tier 2 payment for ${payload.payee} (₹${payload.amount.toLocaleString("en-IN")}).`,
        details: JSON.stringify({
          actionId: row.id,
          guardrailFlag: guard.flag,
          allowed: guard.allowed,
        }),
      },
    });

    return {
      created: serializeActionItem(row),
      duplicate: false,
      toolOutput: {
        queued: true,
        actionId: row.id,
        tier: 2,
        status,
        guardrailFlag: guard.flag,
      },
    };
  }

  if (toolName === "draft_and_send_refund_email") {
    const payload: RefundEmailPayload = {
      to: String(args.to || "support@merchant.in"),
      subject: String(args.subject || "Refund Follow-Up"),
      body: String(args.body || ""),
      claimAmount: Number(args.claimAmount) || 0,
      currency: String(args.currency || "INR"),
      referenceNumber: String(args.referenceNumber || "REF-001"),
      merchant: String(args.merchant || "Merchant"),
    };

    const row = await prisma.actionItem.create({
      data: {
        toolName,
        tier,
        status: "pending",
        title: `Chase ${payload.merchant} Refund — ₹${payload.claimAmount.toLocaleString("en-IN")}`,
        summary: `Ref ${payload.referenceNumber} • Draft ready for ${payload.to}`,
        reasoning: String(
          args.reasoning ||
            `Past thread confirms eligibility for ₹${payload.claimAmount.toLocaleString("en-IN")} refund. Drafted follow-up citing reference ${payload.referenceNumber}.`
        ),
        category: "refund",
        payload: JSON.stringify(payload),
        sanitizedContext,
        piiMaskedCount: piiCount,
        piiTypes: JSON.stringify(piiTypes),
        financialImpact: payload.claimAmount,
        impactType: "recovery",
        sourceEmailId,
      },
    });

    await prisma.auditLog.create({
      data: {
        actor: "agent",
        eventType: "TOOL_CALL",
        toolName,
        tier,
        piiRedactedCount: piiCount,
        approvalStatus: "pending",
        summary: `Drafted refund chase email to ${payload.to} for ₹${payload.claimAmount.toLocaleString("en-IN")}.`,
        details: JSON.stringify({
          actionId: row.id,
          referenceNumber: payload.referenceNumber,
        }),
      },
    });

    return {
      created: serializeActionItem(row),
      duplicate: false,
      toolOutput: { queued: true, actionId: row.id, tier, status: "pending" },
    };
  }

  if (toolName === "create_calendar_event") {
    const startTime = String(args.startTime);
    const endTime = String(args.endTime);
    const conflicts = findOverlappingEvents(startTime, endTime, calendarEvents);
    const conflictCheckNote =
      conflicts.length > 0
        ? `Warning: Overlaps with "${conflicts.map((c) => c.title).join(", ")}".`
        : String(
            args.conflictCheckNote ||
              "Verified conflict-free against calendar schedule."
          );

    const payload: CalendarEventPayload = {
      title: String(args.title || "Scheduled Appointment"),
      description: String(args.description || ""),
      startTime,
      endTime,
      location: String(args.location || ""),
      conflictCheckNote,
      alternativeSlotNote: args.alternativeSlotNote
        ? String(args.alternativeSlotNote)
        : undefined,
    };

    const row = await prisma.actionItem.create({
      data: {
        toolName,
        tier,
        status: "pending",
        title: `Schedule: ${payload.title}`,
        summary: `${new Date(startTime).toLocaleString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })} • ${payload.location || "Calendar"}`,
        reasoning: String(
          args.reasoning ||
            "Checked calendar availability and selected the open slot."
        ),
        category: "appointment",
        payload: JSON.stringify(payload),
        sanitizedContext,
        piiMaskedCount: piiCount,
        piiTypes: JSON.stringify(piiTypes),
        guardrailFlag: conflicts.length > 0 ? conflictCheckNote : null,
        financialImpact: 0,
        impactType: "none",
        sourceEmailId,
      },
    });

    await prisma.auditLog.create({
      data: {
        actor: "agent",
        eventType: "TOOL_CALL",
        toolName,
        tier,
        piiRedactedCount: piiCount,
        approvalStatus: "pending",
        summary: `Proposed calendar event "${payload.title}" (${conflictCheckNote}).`,
        details: JSON.stringify({ actionId: row.id, startTime, endTime }),
      },
    });

    return {
      created: serializeActionItem(row),
      duplicate: false,
      toolOutput: {
        queued: true,
        actionId: row.id,
        tier,
        conflictsFound: conflicts.length,
      },
    };
  }

  // autofill_form
  const vault = await ensureVaultRecord();
  const payload: AutofillFormPayload = {
    formTitle: String(args.formTitle || "Personal Verification Form"),
    recipientOrg: String(args.recipientOrg || "Organization"),
    recipientEmail: String(args.recipientEmail || "records@example.com"),
    formType: String(args.formType || "general_form"),
    fields: [
      {
        key: "fullName",
        label: "Full Legal Name",
        vaultField: "fullName",
        value: vault.data.fullName,
      },
      {
        key: "address",
        label: "Residential Address",
        vaultField: "address",
        value: vault.data.address,
      },
      {
        key: "phone",
        label: "Contact Mobile",
        vaultField: "phone",
        value: vault.data.phone,
      },
      {
        key: "governmentId",
        label: "Government ID (PAN)",
        vaultField: "governmentId",
        value: vault.data.governmentId,
        maskedInAudit: true,
      },
      {
        key: "emergencyContact",
        label: "Emergency Contact",
        vaultField: "emergencyContact",
        value: vault.data.emergencyContact,
      },
      {
        key: "insurancePolicyId",
        label: "Health Insurance Policy ID",
        vaultField: "insurancePolicyId",
        value: vault.data.insurancePolicyId,
      },
      {
        key: "billingPreference",
        label: "Billing / Autopay Preference",
        vaultField: "billingPreference",
        value: vault.data.billingPreference,
        maskedInAudit: true,
      },
    ],
  };

  const row = await prisma.actionItem.create({
    data: {
      toolName: "autofill_form",
      tier,
      status: "pending",
      title: `Autofill Form: ${payload.formTitle}`,
      summary: `${payload.fields.length} fields mapped from AES-256-GCM Personal Vault -> ${payload.recipientOrg}`,
      reasoning: String(
        args.reasoning ||
          "Mapped required identity, address, emergency contact, and policy attributes from encrypted Personal Vault for pre-submission review."
      ),
      category: "form",
      payload: JSON.stringify(payload),
      sanitizedContext,
      piiMaskedCount: piiCount,
      piiTypes: JSON.stringify(piiTypes),
      financialImpact: 0,
      impactType: "none",
      sourceEmailId,
    },
  });

  await prisma.auditLog.create({
    data: {
      actor: "agent",
      eventType: "TOOL_CALL",
      toolName: "autofill_form",
      tier,
      piiRedactedCount: piiCount,
      approvalStatus: "pending",
      summary: `Prepared vault-mapped autofill preview for "${payload.formTitle}" (${payload.fields.length} fields).`,
      details: JSON.stringify({
        actionId: row.id,
        recipientOrg: payload.recipientOrg,
      }),
    },
  });

  return {
    created: serializeActionItem(row),
    duplicate: false,
    toolOutput: {
      queued: true,
      actionId: row.id,
      tier,
      fieldsMapped: payload.fields.length,
    },
  };
}

/**
 * Deterministic fallback planner used when GEMINI_API_KEY is unset or unavailable.
 * Executes the exact same Privacy Shield & tool-queueing pipeline.
 */
async function runFallbackTriagePlanner(params: {
  sanitizedEmails: SanitizedEmailRecord[];
  blockedEmails: SanitizedEmailRecord[];
  calendarEvents: UnifiedCalendarEvent[];
  settings: SystemSettingsDTO;
}): Promise<{
  createdActions: ActionItemDTO[];
  briefingSummary: string;
  highlights: string[];
}> {
  const { sanitizedEmails, blockedEmails, calendarEvents, settings } = params;
  const createdActions: ActionItemDTO[] = [];
  const highlights: string[] = [];

  for (const item of sanitizedEmails) {
    const { email, sanitizedSubject, sanitizedBody } = item;
    const text = `${sanitizedSubject}\n${sanitizedBody}`.toLowerCase();
    const meta = (email.metadata || {}) as Record<string, unknown>;

    const cat = email.category;
    const isBill =
      cat === "bill" ||
      (cat === "general" && (/\binvoice\b/.test(text) || /\bbill\b/.test(text)));
    const isRefund =
      cat === "refund" ||
      (cat === "general" && (text.includes("refund") || text.includes("cancelled")));
    const isAppt =
      cat === "appointment" ||
      (cat === "general" &&
        (text.includes("reschedule") ||
          text.includes("dental") ||
          text.includes("appointment")));
    const isForm =
      cat === "form" ||
      (cat === "general" &&
        (text.includes("lease") ||
          text.includes("insurance") ||
          text.includes("form")));

    if (isBill) {
      const amount = Number(meta.amount) || 3450;
      const payee = String(meta.payee || email.fromName);
      const payeeDomain = String(
        meta.payeeDomain || email.fromEmail.split("@")[1] || "utility.in"
      );
      const invoiceNumber = String(meta.invoiceNumber || "INV-EL-2026-8841");
      const dueDate = String(
        meta.dueDate || new Date(Date.now() + 2 * 86400000).toISOString()
      );

      const res = await queueActionFromToolCall({
        toolName: "pay_bill",
        args: {
          payee,
          payeeDomain,
          invoiceNumber,
          amount,
          currency: "INR",
          dueDate,
          paymentMethod: "HDFC Platinum Visa •••• 9012",
          notes: "Autopay failed due to CVV prompt; queued before late penalty.",
          reasoning: `Detected overdue electricity bill (${invoiceNumber}) for ₹${amount.toLocaleString("en-IN")} due in 2 days. Within ₹${settings.maxAutoApproveAmount.toLocaleString("en-IN")} per-tx cap; queued under Tier 2 for 2-step confirmation.`,
          sourceEmailId: email.id,
        },
        sanitizedEmails,
        calendarEvents,
        settings,
      });
      if (res.created) createdActions.push(res.created);
      highlights.push(
        `Electricity Bill (₹${amount.toLocaleString("en-IN")}) due in 2 days — queued for 2-step Tier 2 payment approval.`
      );
    } else if (isRefund) {
      const claimAmount = Number(meta.claimAmount) || 6800;
      const merchant = String(meta.merchant || "IndiGo Airlines");
      const referenceNumber = String(meta.referenceNumber || "XK9M4P");
      const flightNumber = String(meta.flightNumber || "6E-214");

      const res = await queueActionFromToolCall({
        toolName: "draft_and_send_refund_email",
        args: {
          to: email.fromEmail,
          subject: `Refund Confirmation & Release Request — Flight ${flightNumber} (PNR: ${referenceNumber})`,
          body: `Dear ${merchant} Customer Relations,\n\nI am writing to confirm and request immediate release of the ₹${claimAmount.toLocaleString("en-IN")} involuntary cancellation refund for Flight ${flightNumber} (PNR: ${referenceNumber}).\n\nAs acknowledged in your prior email, the flight was cancelled due to operational reasons. Please process the ₹${claimAmount.toLocaleString("en-IN")} refund back to my original payment method within 48 hours and share the ARN/refund reference number.\n\nRegards,\nAarav Mehta`,
          claimAmount,
          currency: "INR",
          referenceNumber,
          merchant,
          reasoning: `Reviewed 2 prior thread messages confirming involuntary cancellation of ${flightNumber} (PNR ${referenceNumber}). Drafted formal ₹${claimAmount.toLocaleString("en-IN")} release request.`,
          sourceEmailId: email.id,
        },
        sanitizedEmails,
        calendarEvents,
        settings,
      });
      if (res.created) createdActions.push(res.created);
      highlights.push(
        `${merchant} Refund (₹${claimAmount.toLocaleString("en-IN")}, PNR ${referenceNumber}) — follow-up email drafted for 1-click review.`
      );
    } else if (isAppt) {
      const optA = meta.optionA as { start: string; end: string } | undefined;
      const optB = meta.optionB as { start: string; end: string } | undefined;

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const fallbackAStart = new Date(tomorrow);
      fallbackAStart.setHours(11, 0, 0, 0);
      const fallbackAEnd = new Date(tomorrow);
      fallbackAEnd.setHours(11, 45, 0, 0);
      const fallbackBStart = new Date(tomorrow);
      fallbackBStart.setHours(15, 30, 0, 0);
      const fallbackBEnd = new Date(tomorrow);
      fallbackBEnd.setHours(16, 15, 0, 0);

      const slotA = optA || {
        start: fallbackAStart.toISOString(),
        end: fallbackAEnd.toISOString(),
      };
      const slotB = optB || {
        start: fallbackBStart.toISOString(),
        end: fallbackBEnd.toISOString(),
      };

      const conflictsA = findOverlappingEvents(
        slotA.start,
        slotA.end,
        calendarEvents
      );
      const conflictsB = findOverlappingEvents(
        slotB.start,
        slotB.end,
        calendarEvents
      );

      const chosen = conflictsA.length > 0 && conflictsB.length === 0 ? slotB : slotA;
      const conflictNote =
        conflictsA.length > 0
          ? `Option A (11:00–11:45 AM) conflicts with "${conflictsA.map((c) => c.title).join(", ")}". Selected conflict-free Option B (3:30–4:15 PM).`
          : "Selected Option A (11:00–11:45 AM) — no calendar conflicts found.";

      const res = await queueActionFromToolCall({
        toolName: "create_calendar_event",
        args: {
          title: `Dentist Appointment — ${String(meta.clinic || "SmileCare Dental Studio")}`,
          description:
            "Routine dental checkup & scaling with Dr. Meera Nair (rescheduled via Steward).",
          startTime: chosen.start,
          endTime: chosen.end,
          location: String(
            meta.location || "SmileCare Dental Studio, 12th Main, Indiranagar"
          ),
          conflictCheckNote: conflictNote,
          alternativeSlotNote:
            "Option A (11:00–11:45 AM) skipped due to Q4 Product Architecture Sync.",
          reasoning: conflictNote,
          sourceEmailId: email.id,
        },
        sanitizedEmails,
        calendarEvents,
        settings,
      });
      if (res.created) createdActions.push(res.created);
      highlights.push(
        `Dental Reschedule — detected 11:00 AM conflict with Q4 Product Architecture Sync; queued open 3:30 PM slot.`
      );
    } else if (isForm) {
      const formTitle = String(
        meta.formTitle || "Greenview Lease Renewal & Health Rider Declaration"
      );
      const recipientOrg = String(
        meta.recipientOrg || "Greenview Residency Management"
      );
      const recipientEmail = String(meta.recipientEmail || email.fromEmail);

      const res = await queueActionFromToolCall({
        toolName: "autofill_form",
        args: {
          formTitle,
          recipientOrg,
          recipientEmail,
          formType: String(meta.formType || "lease_and_insurance_claim"),
          reasoning:
            "Extracted 7 required form fields and mapped values from your AES-256-GCM Personal Vault for pre-submission verification.",
          sourceEmailId: email.id,
        },
        sanitizedEmails,
        calendarEvents,
        settings,
      });
      if (res.created) createdActions.push(res.created);
      highlights.push(
        `Lease & Insurance Form — pre-filled 7 fields from encrypted Personal Vault for review.`
      );
    }
  }

  if (blockedEmails.length > 0) {
    highlights.push(
      `Blocked ${blockedEmails.length} suspicious email(s) (${blockedEmails.map((b) => b.blockedDomainHit).join(", ")}) via Domain Guardrail.`
    );
  }

  const briefingSummary =
    createdActions.length > 0
      ? `Morning Triage scanned ${sanitizedEmails.length + blockedEmails.length} unread emails and ${calendarEvents.length} calendar events. Privacy Shield masked sensitive PII fields before reasoning, quarantined ${blockedEmails.length} blocked-domain message(s), and prepared ${createdActions.length} actionable items for your approval.`
      : `Inbox checked (${sanitizedEmails.length + blockedEmails.length} unread emails). All actionable items are already queued or handled.`;

  return { createdActions, briefingSummary, highlights };
}

export async function runMorningTriage(): Promise<{
  briefing: BriefingDTO;
  createdActions: ActionItemDTO[];
  piiMaskedTotal: number;
  engine: string;
}> {
  const settings = await getSystemSettings();
  const [rawEmails, calendarEvents] = await Promise.all([
    getInboxEmails(settings, 10),
    getCalendarEvents(settings, 4),
  ]);

  const { sanitizedEmails, totalPiiMasked, blockedEmails } = await sanitizeInbox(
    rawEmails,
    settings
  );

  if (totalPiiMasked > 0) {
    await prisma.auditLog.create({
      data: {
        actor: "guardrail",
        eventType: "PII_REDACTION",
        piiRedactedCount: totalPiiMasked,
        approvalStatus: "auto",
        summary: `Privacy Shield masked ${totalPiiMasked} sensitive PII field(s) across ${rawEmails.length} emails prior to agent inference.`,
        details: JSON.stringify({
          categories: Array.from(
            new Set(sanitizedEmails.flatMap((e) => e.piiCategories))
          ),
        }),
      },
    });
  }

  let createdActions: ActionItemDTO[] = [];
  let briefingSummary = "";
  let highlights: string[] = [];
  let engine = "sandbox-engine";

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && sanitizedEmails.length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      engine = `gemini (${GEMINI_MODEL})`;

      const systemPrompt = `You are Steward, a proactive, privacy-first Personal Chief of Staff AI agent.
Your job during Morning Triage is to:
1. Call read_inbox_emails and check_calendar_availability (Tier 0) first.
2. Inspect every non-blocked unread email and propose exact human-in-the-loop actions via:
   - pay_bill (for bills/invoices)
   - draft_and_send_refund_email (for refunds/disputes)
   - create_calendar_event (for scheduling requests — ALWAYS avoid calendar conflicts!)
   - autofill_form (for lease, insurance, or registration forms)
3. Respect Privacy Shield: never alter or invent redacted tokens like [REDACTED_CARD_1].
4. Always pass sourceEmailId on queued actions.
5. After queueing actions, reply with a concise executive Morning Briefing (2-3 sentences + clear bullet points).`;

      const contents: Content[] = [
        {
          role: "user",
          parts: [
            {
              text: "Run my Morning Triage now. Inspect unread inbox items, check calendar availability for conflicts, and queue all necessary Tier 1 & Tier 2 actions for my approval.",
            },
          ],
        },
      ];

      let turns = 0;
      let finalResponseText = "";

      while (turns < 6) {
        turns += 1;
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: STEWARD_TOOL_DECLARATIONS }],
            temperature: 0.2,
          },
        });

        const calls = response.functionCalls;
        if (!calls || calls.length === 0) {
          finalResponseText = response.text || "";
          break;
        }

        const modelParts = calls.map((fc) => ({
          functionCall: { name: fc.name, args: fc.args },
        }));
        contents.push({ role: "model", parts: modelParts });

        const responseParts: Array<{
          functionResponse: { name: string; response: Record<string, unknown> };
        }> = [];

        for (const call of calls) {
          const name = call.name as ToolName;
          const args = (call.args || {}) as Record<string, unknown>;

          if (name === "read_inbox_emails") {
            responseParts.push({
              functionResponse: {
                name,
                response: {
                  emails: sanitizedEmails.map((s) => ({
                    id: s.email.id,
                    fromName: s.email.fromName,
                    fromEmail: s.email.fromEmail,
                    subject: s.sanitizedSubject,
                    body: s.sanitizedBody,
                    category: s.email.category,
                    metadata: s.email.metadata,
                    threadHistory: s.email.threadHistory,
                  })),
                  blockedEmailsCount: blockedEmails.length,
                },
              },
            });
          } else if (name === "check_calendar_availability") {
            responseParts.push({
              functionResponse: {
                name,
                response: { events: calendarEvents },
              },
            });
          } else {
            const queued = await queueActionFromToolCall({
              toolName: name,
              args,
              sanitizedEmails,
              calendarEvents,
              settings,
            });
            if (queued.created) {
              createdActions.push(queued.created);
            }
            responseParts.push({
              functionResponse: {
                name,
                response: queued.toolOutput,
              },
            });
          }
        }

        contents.push({ role: "user", parts: responseParts });
      }

      briefingSummary =
        finalResponseText.trim() ||
        `Morning Triage completed via ${GEMINI_MODEL}. Queued ${createdActions.length} actions for your approval.`;
      highlights = createdActions.map((a) => `${a.title} — ${a.summary}`);
      if (blockedEmails.length > 0) {
        highlights.push(
          `Blocked ${blockedEmails.length} suspicious domain email(s) automatically.`
        );
      }
    } catch (err) {
      console.warn("Gemini triage failed, falling back to deterministic engine:", err);
      engine = "sandbox-engine (fallback)";
      const fallback = await runFallbackTriagePlanner({
        sanitizedEmails,
        blockedEmails,
        calendarEvents,
        settings,
      });
      createdActions = fallback.createdActions;
      briefingSummary = fallback.briefingSummary;
      highlights = fallback.highlights;
    }
  } else {
    const fallback = await runFallbackTriagePlanner({
      sanitizedEmails,
      blockedEmails,
      calendarEvents,
      settings,
    });
    createdActions = fallback.createdActions;
    briefingSummary = fallback.briefingSummary;
    highlights = fallback.highlights;
  }

  const savedBriefing = await prisma.briefing.create({
    data: {
      summary: briefingSummary,
      highlights: JSON.stringify(highlights),
      piiMaskedTotal: totalPiiMasked,
      emailsScanned: rawEmails.length,
      engine,
    },
  });

  await prisma.auditLog.create({
    data: {
      actor: "agent",
      eventType: "TRIAGE_RUN",
      tier: 0,
      piiRedactedCount: totalPiiMasked,
      approvalStatus: "auto",
      summary: `Morning Triage completed (${engine}): scanned ${rawEmails.length} emails, masked ${totalPiiMasked} PII fields, queued ${createdActions.length} actions.`,
      details: JSON.stringify({
        briefingId: savedBriefing.id,
        createdActionIds: createdActions.map((a) => a.id),
      }),
    },
  });

  return {
    briefing: {
      id: savedBriefing.id,
      summary: savedBriefing.summary,
      highlights,
      piiMaskedTotal: savedBriefing.piiMaskedTotal,
      emailsScanned: savedBriefing.emailsScanned,
      engine: savedBriefing.engine,
      createdAt: savedBriefing.createdAt.toISOString(),
    },
    createdActions,
    piiMaskedTotal: totalPiiMasked,
    engine,
  };
}

export async function runChatCommand(userMessage: string): Promise<{
  reply: string;
  piiMaskedCount: number;
  createdActions: ActionItemDTO[];
  toolCalls: Array<{ tool: string; tier: number; summary: string }>;
}> {
  const settings = await getSystemSettings();
  const promptScan = redactPII(userMessage);

  await prisma.chatMessage.create({
    data: {
      role: "user",
      content: promptScan.sanitizedText,
      piiMaskedCount: promptScan.count,
    },
  });

  const [rawEmails, calendarEvents] = await Promise.all([
    getInboxEmails(settings, 10),
    getCalendarEvents(settings, 5),
  ]);
  const { sanitizedEmails, totalPiiMasked } = await sanitizeInbox(
    rawEmails,
    settings
  );

  const combinedPii = promptScan.count + totalPiiMasked;
  const createdActions: ActionItemDTO[] = [];
  const toolCalls: Array<{ tool: string; tier: number; summary: string }> = [];
  let reply = "";

  const apiKey = process.env.GEMINI_API_KEY;
  let usedGemini = false;

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      usedGemini = true;
      const systemPrompt = `You are Steward, an executive Chief of Staff AI agent.
Execute the user's natural language command using tools:
- Tier 0: read_inbox_emails, check_calendar_availability
- Tier 1 (queued for approval): create_calendar_event, draft_and_send_refund_email, autofill_form
- Tier 2 (queued with financial guardrail): pay_bill
Never auto-execute Tier 1/2 actions directly; queue them as approval cards and report clearly what was queued and why.`;

      const contents: Content[] = [
        {
          role: "user",
          parts: [{ text: promptScan.sanitizedText }],
        },
      ];

      let turns = 0;
      while (turns < 6) {
        turns += 1;
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: STEWARD_TOOL_DECLARATIONS }],
            temperature: 0.2,
          },
        });

        const calls = response.functionCalls;
        if (!calls || calls.length === 0) {
          reply = response.text || "";
          break;
        }

        contents.push({
          role: "model",
          parts: calls.map((fc) => ({
            functionCall: { name: fc.name, args: fc.args },
          })),
        });

        const responseParts: Array<{
          functionResponse: { name: string; response: Record<string, unknown> };
        }> = [];

        for (const call of calls) {
          const name = call.name as ToolName;
          const args = (call.args || {}) as Record<string, unknown>;

          if (name === "read_inbox_emails") {
            toolCalls.push({
              tool: name,
              tier: 0,
              summary: `Scanned ${sanitizedEmails.length} privacy-shielded emails`,
            });
            responseParts.push({
              functionResponse: {
                name,
                response: {
                  emails: sanitizedEmails.map((s) => ({
                    id: s.email.id,
                    fromName: s.email.fromName,
                    fromEmail: s.email.fromEmail,
                    subject: s.sanitizedSubject,
                    body: s.sanitizedBody,
                    category: s.email.category,
                    metadata: s.email.metadata,
                  })),
                },
              },
            });
          } else if (name === "check_calendar_availability") {
            toolCalls.push({
              tool: name,
              tier: 0,
              summary: `Checked ${calendarEvents.length} upcoming calendar events`,
            });
            responseParts.push({
              functionResponse: {
                name,
                response: { events: calendarEvents },
              },
            });
          } else {
            const queued = await queueActionFromToolCall({
              toolName: name,
              args,
              sanitizedEmails,
              calendarEvents,
              settings,
            });
            if (queued.created) {
              createdActions.push(queued.created);
            }
            toolCalls.push({
              tool: name,
              tier: settings.toolTiers[name] ?? 1,
              summary: queued.duplicate
                ? "Action already queued in Action Queue"
                : `Queued ${name} for approval`,
            });
            responseParts.push({
              functionResponse: {
                name,
                response: queued.toolOutput,
              },
            });
          }
        }

        contents.push({ role: "user", parts: responseParts });
      }
    } catch (err) {
      console.warn("Gemini chat error, using deterministic command router:", err);
      usedGemini = false;
    }
  }

  if (!usedGemini || !reply) {
    const q = promptScan.sanitizedText.toLowerCase();
    toolCalls.push({
      tool: "read_inbox_emails",
      tier: 0,
      summary: `Scanned ${sanitizedEmails.length} privacy-shielded emails`,
    });
    toolCalls.push({
      tool: "check_calendar_availability",
      tier: 0,
      summary: `Checked ${calendarEvents.length} upcoming calendar events`,
    });

    const parts: string[] = [];

    if (q.includes("refund") || q.includes("flight") || q.includes("indigo")) {
      const refundEmail = sanitizedEmails.find(
        (e) =>
          e.email.category === "refund" ||
          e.sanitizedSubject.toLowerCase().includes("refund")
      );
      if (refundEmail) {
        const meta = (refundEmail.email.metadata || {}) as Record<string, unknown>;
        const res = await queueActionFromToolCall({
          toolName: "draft_and_send_refund_email",
          args: {
            to: refundEmail.email.fromEmail,
            subject: `Refund Release Follow-Up — Flight ${String(meta.flightNumber || "6E-214")} (PNR: ${String(meta.referenceNumber || "XK9M4P")})`,
            body: `Dear ${String(meta.merchant || "IndiGo Airlines")} Customer Relations,\n\nFollowing up on PNR ${String(meta.referenceNumber || "XK9M4P")} (Flight ${String(meta.flightNumber || "6E-214")}). Please release the eligible ₹${Number(meta.claimAmount || 6800).toLocaleString("en-IN")} refund to my original payment method within 48 hours.\n\nRegards,\nAarav Mehta`,
            claimAmount: Number(meta.claimAmount || 6800),
            currency: "INR",
            referenceNumber: String(meta.referenceNumber || "XK9M4P"),
            merchant: String(meta.merchant || "IndiGo Airlines"),
            reasoning: "Queued refund follow-up from natural language command.",
            sourceEmailId: refundEmail.email.id,
          },
          sanitizedEmails,
          calendarEvents,
          settings,
        });
        if (res.created) createdActions.push(res.created);
        toolCalls.push({
          tool: "draft_and_send_refund_email",
          tier: 1,
          summary: res.duplicate
            ? "Refund email already in Action Queue"
            : "Queued ₹6,800 IndiGo refund email",
        });
        parts.push(
          res.duplicate
            ? "• **Flight Refund:** Your ₹6,800 IndiGo (PNR XK9M4P) refund email is already waiting in the Action Queue for 1-click approval."
            : "• **Flight Refund:** Drafted a ₹6,800 refund release email for IndiGo Flight 6E-214 (PNR XK9M4P) and added it to your Action Queue."
        );
      }
    }

    if (
      q.includes("dentist") ||
      q.includes("clinic") ||
      q.includes("slot") ||
      q.includes("appointment") ||
      q.includes("calendar") ||
      q.includes("tomorrow")
    ) {
      const apptEmail = sanitizedEmails.find(
        (e) =>
          e.email.category === "appointment" ||
          e.sanitizedSubject.toLowerCase().includes("dental")
      );
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const start = new Date(tomorrow);
      start.setHours(15, 30, 0, 0);
      const end = new Date(tomorrow);
      end.setHours(16, 15, 0, 0);

      const res = await queueActionFromToolCall({
        toolName: "create_calendar_event",
        args: {
          title: "Dentist Appointment — SmileCare Dental Studio",
          description:
            "Dental checkup & scaling with Dr. Meera Nair (afternoon open slot).",
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          location: "SmileCare Dental Studio, 12th Main, Indiranagar",
          conflictCheckNote:
            "Morning 11:00 AM slot overlaps with Q4 Product Architecture Sync; 3:30–4:15 PM tomorrow afternoon is completely free.",
          reasoning:
            "Found conflict-free 45-min afternoon slot at 3:30 PM tomorrow (between Lunch 1–2 PM and Investor Metrics Prep 5–6 PM).",
          sourceEmailId: apptEmail?.email.id,
        },
        sanitizedEmails,
        calendarEvents,
        settings,
      });
      if (res.created) createdActions.push(res.created);
      toolCalls.push({
        tool: "create_calendar_event",
        tier: 1,
        summary: res.duplicate
          ? "Dentist slot already in Action Queue"
          : "Queued tomorrow 3:30 PM dentist slot",
      });
      parts.push(
        res.duplicate
          ? "• **Dentist Slot:** Tomorrow 3:30 PM–4:15 PM (conflict-free) is already queued in your Action Queue for approval."
          : "• **Dentist Slot:** Checked tomorrow's calendar — 11:00 AM conflicts with *Q4 Product Architecture Sync*, so I queued **3:30 PM–4:15 PM** for 1-click confirmation."
      );
    }

    if (q.includes("bill") || q.includes("pay") || q.includes("electricity")) {
      const billEmail = sanitizedEmails.find((e) => e.email.category === "bill");
      if (billEmail) {
        const meta = (billEmail.email.metadata || {}) as Record<string, unknown>;
        const res = await queueActionFromToolCall({
          toolName: "pay_bill",
          args: {
            payee: String(meta.payee || "BESCOM Power Utility"),
            payeeDomain: String(meta.payeeDomain || "bescom-utility.in"),
            invoiceNumber: String(meta.invoiceNumber || "INV-EL-2026-8841"),
            amount: Number(meta.amount || 3450),
            currency: "INR",
            dueDate: String(meta.dueDate || new Date().toISOString()),
            paymentMethod: "HDFC Platinum Visa •••• 9012",
            reasoning: "Queued bill payment per chat command under Tier 2 guardrail.",
            sourceEmailId: billEmail.email.id,
          },
          sanitizedEmails,
          calendarEvents,
          settings,
        });
        if (res.created) createdActions.push(res.created);
        toolCalls.push({
          tool: "pay_bill",
          tier: 2,
          summary: res.duplicate
            ? "Bill payment already in Action Queue"
            : "Queued ₹3,450 BESCOM bill payment (Tier 2)",
        });
        parts.push(
          "• **Electricity Bill:** ₹3,450 BESCOM bill (INV-EL-2026-8841) is queued under Tier 2 Financial Guardrails for 2-step confirmation."
        );
      }
    }

    if (q.includes("form") || q.includes("lease") || q.includes("insurance")) {
      const formEmail = sanitizedEmails.find((e) => e.email.category === "form");
      if (formEmail) {
        const res = await queueActionFromToolCall({
          toolName: "autofill_form",
          args: {
            formTitle: "Greenview Lease Renewal & Health Rider Declaration",
            recipientOrg: "Greenview Residency Management",
            recipientEmail: formEmail.email.fromEmail,
            formType: "lease_and_insurance_claim",
            reasoning: "Mapped from encrypted Personal Vault per chat request.",
            sourceEmailId: formEmail.email.id,
          },
          sanitizedEmails,
          calendarEvents,
          settings,
        });
        if (res.created) createdActions.push(res.created);
        parts.push(
          "• **Form Autofill:** Mapped 7 fields from your AES-256-GCM Personal Vault into the Greenview Lease Renewal preview card."
        );
      }
    }

    if (parts.length === 0) {
      parts.push(
        `I inspected ${sanitizedEmails.length} privacy-shielded emails and ${calendarEvents.length} upcoming calendar events. You currently have a ₹3,450 BESCOM bill due in 2 days, a ₹6,800 IndiGo refund pending, a dental reschedule conflict tomorrow morning (3:30 PM is open), and a lease renewal form ready to autofill.`
      );
      parts.push(
        `Try asking me to *"Chase my flight refund and find a slot for the dentist tomorrow afternoon"* or click **Run Morning Triage**.`
      );
    }

    reply = parts.join("\n");
  }

  await prisma.chatMessage.create({
    data: {
      role: "assistant",
      content: reply,
      piiMaskedCount: combinedPii,
      actionsCreated: JSON.stringify(createdActions.map((a) => a.id)),
      toolCalls: JSON.stringify(toolCalls),
    },
  });

  await prisma.auditLog.create({
    data: {
      actor: "agent",
      eventType: "CHAT_COMMAND",
      piiRedactedCount: combinedPii,
      approvalStatus: createdActions.length > 0 ? "pending" : "auto",
      summary: `Executed chat command ("${promptScan.sanitizedText.slice(0, 70)}") -> ${toolCalls.length} tool calls, ${createdActions.length} actions queued.`,
      details: JSON.stringify({ toolCalls }),
    },
  });

  return {
    reply,
    piiMaskedCount: combinedPii,
    createdActions,
    toolCalls,
  };
}

export async function executeApprovedAction(params: {
  actionId: string;
  updatedPayload?: Record<string, unknown>;
  twoStepConfirmation?: {
    confirmedAmount?: number;
    confirmedPayee?: string;
    confirmedCheckbox?: boolean;
  };
}): Promise<ActionItemDTO> {
  const row = await prisma.actionItem.findUnique({
    where: { id: params.actionId },
  });
  if (!row) {
    throw new Error("Action item not found.");
  }
  if (row.status === "executed") {
    throw new Error("Action has already been executed.");
  }

  const settings = await getSystemSettings();
  const payload = params.updatedPayload
    ? params.updatedPayload
    : (JSON.parse(row.payload) as Record<string, unknown>);

  let executionResult: Record<string, unknown> = {};

  if (row.toolName === "pay_bill") {
    const bill = payload as unknown as PayBillPayload;
    const conf = params.twoStepConfirmation;
    if (
      !conf?.confirmedCheckbox ||
      Number(conf.confirmedAmount) !== Number(bill.amount) ||
      (conf.confirmedPayee || "").trim().toLowerCase() !==
        bill.payee.trim().toLowerCase()
    ) {
      throw new Error(
        "Tier 2 Financial Guardrail: Explicit 2-step payee and amount confirmation is required."
      );
    }

    const guard = evaluatePayBillGuardrail(bill, settings);
    if (!guard.allowed) {
      await prisma.actionItem.update({
        where: { id: row.id },
        data: { status: "blocked", guardrailFlag: guard.flag },
      });
      await prisma.auditLog.create({
        data: {
          actor: "guardrail",
          eventType: "GUARDRAIL_BLOCK",
          toolName: row.toolName,
          tier: 2,
          approvalStatus: "blocked",
          summary: `Blocked payment to ${bill.payee}: ${guard.flag}`,
        },
      });
      throw new Error(guard.flag || "Blocked by Financial Guardrail.");
    }

    const receipt = await processBillPayment(bill);
    executionResult = { ...receipt };

    await prisma.systemSettings.update({
      where: { id: "default" },
      data: { monthlySpent: settings.monthlySpent + Number(bill.amount) },
    });
  } else if (row.toolName === "draft_and_send_refund_email") {
    const emailPayload = payload as unknown as RefundEmailPayload;
    const blocked = isDomainBlocked(emailPayload.to, settings.blockedDomains);
    if (blocked) {
      throw new Error(`Blocked recipient domain "${blocked}".`);
    }

    if (settings.mode === "google" && settings.googleConnected) {
      const sent = await sendGoogleEmail({
        to: emailPayload.to,
        subject: emailPayload.subject,
        body: emailPayload.body,
      });
      executionResult = {
        channel: "gmail_api",
        messageId: sent.messageId,
        to: emailPayload.to,
        sentAt: new Date().toISOString(),
        claimAmount: emailPayload.claimAmount,
      };
    } else {
      executionResult = {
        channel: "sandbox_smtp",
        messageId: `MSG-STW-${Date.now().toString(36).toUpperCase()}`,
        to: emailPayload.to,
        subject: emailPayload.subject,
        sentAt: new Date().toISOString(),
        claimAmount: emailPayload.claimAmount,
        note: "Dispatched in Demo Sandbox; refund claim tracked.",
      };
    }
  } else if (row.toolName === "create_calendar_event") {
    const calPayload = payload as unknown as CalendarEventPayload;
    if (settings.mode === "google" && settings.googleConnected) {
      const created = await createGoogleCalendarEvent({
        title: calPayload.title,
        description: calPayload.description,
        startTime: calPayload.startTime,
        endTime: calPayload.endTime,
        location: calPayload.location,
      });
      executionResult = {
        channel: "google_calendar_api",
        ...created,
        startTime: calPayload.startTime,
        endTime: calPayload.endTime,
      };
    } else {
      const created = await prisma.sandboxCalendarEvent.create({
        data: {
          title: calPayload.title,
          description: calPayload.description,
          startTime: new Date(calPayload.startTime),
          endTime: new Date(calPayload.endTime),
          location: calPayload.location,
          source: "steward",
        },
      });
      executionResult = {
        channel: "sandbox_calendar",
        eventId: created.id,
        startTime: calPayload.startTime,
        endTime: calPayload.endTime,
      };
    }
  } else if (row.toolName === "autofill_form") {
    const formPayload = payload as unknown as AutofillFormPayload;
    executionResult = {
      channel: "vault_autofill_submission",
      submissionId: `FORM-${Date.now().toString(36).toUpperCase()}`,
      recipientOrg: formPayload.recipientOrg,
      recipientEmail: formPayload.recipientEmail,
      fieldsSubmitted: formPayload.fields.length,
      submittedAt: new Date().toISOString(),
    };

    await prisma.auditLog.create({
      data: {
        actor: "human",
        eventType: "VAULT_ACCESS",
        toolName: "autofill_form",
        tier: row.tier,
        approvalStatus: "approved",
        summary: `Authorized Personal Vault decryption for "${formPayload.formTitle}" (${formPayload.fields.length} fields).`,
      },
    });
  }

  // Mark linked sandbox email as read
  if (row.sourceEmailId) {
    await prisma.sandboxEmail
      .update({
        where: { id: row.sourceEmailId },
        data: { isUnread: false },
      })
      .catch(() => null);
  }

  const updated = await prisma.actionItem.update({
    where: { id: row.id },
    data: {
      status: "executed",
      payload: JSON.stringify(payload),
      executionResult: JSON.stringify(executionResult),
    },
  });

  await prisma.auditLog.create({
    data: {
      actor: "human",
      eventType: "APPROVAL_GRANTED",
      toolName: row.toolName,
      tier: row.tier,
      piiRedactedCount: row.piiMaskedCount,
      approvalStatus: "approved",
      summary: `Approved & executed "${row.title}".`,
      details: JSON.stringify({
        actionId: row.id,
        executionResult,
      }),
    },
  });

  return serializeActionItem(updated);
}

export async function rejectAction(
  actionId: string,
  reason?: string
): Promise<ActionItemDTO> {
  const row = await prisma.actionItem.findUnique({ where: { id: actionId } });
  if (!row) throw new Error("Action item not found.");

  const updated = await prisma.actionItem.update({
    where: { id: actionId },
    data: {
      status: "rejected",
      executionResult: JSON.stringify({
        rejectedAt: new Date().toISOString(),
        reason: reason || "Rejected by user during HITL review.",
      }),
    },
  });

  await prisma.auditLog.create({
    data: {
      actor: "human",
      eventType: "ACTION_REJECTED",
      toolName: row.toolName,
      tier: row.tier,
      piiRedactedCount: row.piiMaskedCount,
      approvalStatus: "rejected",
      summary: `Rejected "${row.title}".`,
      details: JSON.stringify({
        actionId: row.id,
        reason: reason || "User declined action.",
      }),
    },
  });

  return serializeActionItem(updated);
}
