"use client";

import React, { useState } from "react";
import {
  CreditCard,
  Mail,
  Calendar,
  FileText,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertTriangle,
  Lock,
} from "lucide-react";
import type {
  ActionItemDTO,
  AutofillFormPayload,
  CalendarEventPayload,
  PayBillPayload,
  RefundEmailPayload,
  SystemSettingsDTO,
} from "@/lib/types";

interface ActionCardProps {
  action: ActionItemDTO;
  settings: SystemSettingsDTO | null;
  onUpdated: () => Promise<void> | void;
}

export function ActionCard({ action, settings, onUpdated }: ActionCardProps) {
  const [showReasoning, setShowReasoning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable states per tool
  const [emailDraft, setEmailDraft] = useState<RefundEmailPayload>(() => ({
    ...(action.payload as unknown as RefundEmailPayload),
  }));
  const [formDraft, setFormDraft] = useState<AutofillFormPayload>(() => ({
    ...(action.payload as unknown as AutofillFormPayload),
  }));
  const [calDraft, setCalDraft] = useState<CalendarEventPayload>(() => ({
    ...(action.payload as unknown as CalendarEventPayload),
  }));

  // Tier 2 two-step payment confirmation
  const [showTwoStep, setShowTwoStep] = useState(false);
  const billPayload = action.payload as unknown as PayBillPayload;
  const [confirmPayee, setConfirmPayee] = useState("");
  const [confirmAmount, setConfirmAmount] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);

  const isPending = action.status === "pending";

  const categoryMeta: Record<
    string,
    { icon: React.ComponentType<{ className?: string }>; bg: string; fg: string }
  > = {
    bill: { icon: CreditCard, bg: "bg-amber-50", fg: "text-amber-700" },
    refund: { icon: Mail, bg: "bg-emerald-50", fg: "text-emerald-700" },
    appointment: { icon: Calendar, bg: "bg-indigo-50", fg: "text-indigo-700" },
    form: { icon: FileText, bg: "bg-stone-100", fg: "text-stone-700" },
  };
  const meta = categoryMeta[action.category] || categoryMeta.form;
  const Icon = meta.icon;

  const tierLabel =
    action.tier === 2
      ? "Tier 2 • 2-Step Financial Guardrail"
      : action.tier === 1
      ? "Tier 1 • 1-Click Approval"
      : "Tier 0 • Auto";

  const tierStyle =
    action.tier === 2
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : action.tier === 1
      ? "bg-stone-100 text-stone-700 border-stone-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  const statusBadge: Record<string, string> = {
    pending: "bg-amber-100 text-amber-900 border-amber-200",
    executed: "bg-emerald-100 text-emerald-900 border-emerald-200",
    rejected: "bg-stone-200 text-stone-700 border-stone-300",
    blocked: "bg-rose-100 text-rose-900 border-rose-200",
  };

  async function handleApprove() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      let updatedPayload: Record<string, unknown> = action.payload;
      if (action.toolName === "draft_and_send_refund_email") {
        updatedPayload = emailDraft as unknown as Record<string, unknown>;
      } else if (action.toolName === "autofill_form") {
        updatedPayload = formDraft as unknown as Record<string, unknown>;
      } else if (action.toolName === "create_calendar_event") {
        updatedPayload = calDraft as unknown as Record<string, unknown>;
      }

      const body: Record<string, unknown> = { updatedPayload };
      if (action.toolName === "pay_bill") {
        body.twoStepConfirmation = {
          confirmedPayee: confirmPayee,
          confirmedAmount: Number(confirmAmount),
          confirmedCheckbox: confirmChecked,
        };
      }

      const res = await fetch(`/api/actions/${action.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Approval failed.");
      } else {
        setShowTwoStep(false);
        await onUpdated();
      }
    } catch {
      setErrorMsg("Network error while executing action.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/actions/${action.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Declined by user in Action Queue." }),
      });
      if (res.ok) {
        await onUpdated();
      } else {
        const data = await res.json();
        setErrorMsg(data.error || "Failed to reject action.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl bg-white border border-[#E7E5E0] shadow-xs overflow-hidden transition hover:border-[#D6D3CD]">
      {/* Header Row */}
      <div className="p-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`h-10 w-10 rounded-xl ${meta.bg} ${meta.fg} flex items-center justify-center shrink-0`}
          >
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="font-semibold text-sm sm:text-base text-[#1C1917]">
                {action.title}
              </h3>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full border capitalize ${
                  statusBadge[action.status] || statusBadge.pending
                }`}
              >
                {action.status}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#57534E]">{action.summary}</p>
          </div>
        </div>

        {/* Tier & PII Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[11px] font-medium px-2.5 py-1 rounded-full border ${tierStyle}`}
          >
            {tierLabel}
          </span>
          {action.piiMaskedCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              {action.piiMaskedCount} PII masked
              {action.piiTypes.length > 0
                ? ` (${action.piiTypes.join(", ")})`
                : ""}
            </span>
          )}
        </div>
      </div>

      {/* Guardrail Alert if any */}
      {action.guardrailFlag && (
        <div className="mx-5 mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{action.guardrailFlag}</span>
        </div>
      )}

      {/* Agent Reasoning + Editable Payload Preview */}
      <div className="px-5 pb-4 space-y-3">
        <div className="rounded-xl bg-[#FAF9F6] border border-[#E7E5E0] p-3.5 text-xs text-[#44403C]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-semibold text-[#1C1917]">
              Steward Reasoning
            </span>
            <button
              type="button"
              onClick={() => setShowReasoning((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
            >
              {showReasoning ? "Hide" : "Inspect"} Redacted Context
              {showReasoning ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <p className="leading-relaxed">{action.reasoning}</p>

          {showReasoning && (
            <div className="mt-3 pt-3 border-t border-[#E7E5E0]">
              <div className="text-[11px] font-semibold text-emerald-800 mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Privacy-Shielded Context Sent to Agent (Raw PII Never Leaves Server)
              </div>
              <pre className="whitespace-pre-wrap font-mono text-[11px] bg-white border border-[#E7E5E0] rounded-lg p-2.5 text-[#44403C] max-h-48 overflow-y-auto">
                {action.sanitizedContext}
              </pre>
            </div>
          )}
        </div>

        {/* Tool-specific Editable Preview */}
        {action.toolName === "draft_and_send_refund_email" && (
          <div className="rounded-xl border border-[#E7E5E0] bg-white p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-[#1C1917]">
              Email Draft Preview {isPending && "(Editable before sending)"}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#78716C] mb-1">
                  Recipient
                </label>
                <input
                  type="text"
                  disabled={!isPending}
                  value={emailDraft.to || ""}
                  onChange={(e) =>
                    setEmailDraft({ ...emailDraft, to: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] disabled:opacity-75"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#78716C] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  disabled={!isPending}
                  value={emailDraft.subject || ""}
                  onChange={(e) =>
                    setEmailDraft({ ...emailDraft, subject: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] disabled:opacity-75"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-[#78716C] mb-1">
                Body
              </label>
              <textarea
                rows={4}
                disabled={!isPending}
                value={emailDraft.body || ""}
                onChange={(e) =>
                  setEmailDraft({ ...emailDraft, body: e.target.value })
                }
                className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#1C1917] leading-relaxed disabled:opacity-75"
              />
            </div>
          </div>
        )}

        {action.toolName === "autofill_form" && (
          <div className="rounded-xl border border-[#E7E5E0] bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#1C1917] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-700" />
                Vault-Mapped Form Fields{" "}
                {isPending && "(Review & Edit before submission)"}
              </div>
              <span className="text-[11px] text-[#78716C]">
                To: {formDraft.recipientOrg}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(formDraft.fields || []).map((field, idx) => (
                <div key={field.key}>
                  <label className="block text-[11px] text-[#78716C] mb-1">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    disabled={!isPending}
                    value={field.value}
                    onChange={(e) => {
                      const nextFields = [...formDraft.fields];
                      nextFields[idx] = { ...field, value: e.target.value };
                      setFormDraft({ ...formDraft, fields: nextFields });
                    }}
                    className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] disabled:opacity-75"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {action.toolName === "create_calendar_event" && (
          <div className="rounded-xl border border-[#E7E5E0] bg-white p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-[#1C1917]">
              Proposed Calendar Event
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#78716C] mb-1">
                  Event Title
                </label>
                <input
                  type="text"
                  disabled={!isPending}
                  value={calDraft.title || ""}
                  onChange={(e) =>
                    setCalDraft({ ...calDraft, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] disabled:opacity-75"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#78716C] mb-1">
                  Location
                </label>
                <input
                  type="text"
                  disabled={!isPending}
                  value={calDraft.location || ""}
                  onChange={(e) =>
                    setCalDraft({ ...calDraft, location: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1917] disabled:opacity-75"
                />
              </div>
            </div>
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <strong>Conflict Check:</strong> {calDraft.conflictCheckNote}
            </div>
          </div>
        )}

        {action.toolName === "pay_bill" && (
          <div className="rounded-xl border border-[#E7E5E0] bg-white p-3.5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-[#78716C]">Payee</div>
                <div className="font-semibold text-[#1C1917]">
                  {billPayload.payee}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#78716C]">Invoice #</div>
                <div className="font-mono font-medium text-[#1C1917]">
                  {billPayload.invoiceNumber}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#78716C]">Amount</div>
                <div className="font-semibold text-amber-800">
                  ₹{Number(billPayload.amount).toLocaleString("en-IN")}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#78716C]">Per-Tx Cap Check</div>
                <div className="font-medium text-emerald-700">
                  {settings
                    ? `₹${Number(billPayload.amount).toLocaleString("en-IN")} / ₹${settings.maxAutoApproveAmount.toLocaleString("en-IN")}`
                    : "Verified"}
                </div>
              </div>
            </div>

            {/* 2-Step Confirmation Box */}
            {isPending && showTwoStep && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-700" />
                    Step 2 of 2: Explicit Payee & Amount Confirmation
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmPayee(billPayload.payee);
                      setConfirmAmount(String(billPayload.amount));
                    }}
                    className="text-[11px] font-medium text-amber-800 underline hover:text-amber-950 cursor-pointer"
                  >
                    Quick-fill verified values
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-amber-900 mb-1">
                      Confirm Payee ({billPayload.payee})
                    </label>
                    <input
                      type="text"
                      placeholder={billPayload.payee}
                      value={confirmPayee}
                      onChange={(e) => setConfirmPayee(e.target.value)}
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-[#1C1917]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-amber-900 mb-1">
                      Confirm Amount in INR ({billPayload.amount})
                    </label>
                    <input
                      type="number"
                      placeholder={String(billPayload.amount)}
                      value={confirmAmount}
                      onChange={(e) => setConfirmAmount(e.target.value)}
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-[#1C1917]"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    className="rounded border-amber-400"
                  />
                  <span>
                    I explicitly authorize Steward to pay{" "}
                    <strong>
                      ₹{Number(billPayload.amount).toLocaleString("en-IN")}
                    </strong>{" "}
                    to <strong>{billPayload.payee}</strong> via sandboxed
                    payment gateway.
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Execution Receipt */}
        {action.status === "executed" && action.executionResult && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Executed cleanly</strong>
                {typeof action.executionResult.transactionId === "string" &&
                  ` • Receipt: ${action.executionResult.transactionId}`}
                {typeof action.executionResult.messageId === "string" &&
                  ` • Message ID: ${action.executionResult.messageId}`}
                {typeof action.executionResult.eventId === "string" &&
                  ` • Event ID: ${action.executionResult.eventId}`}
                {typeof action.executionResult.submissionId === "string" &&
                  ` • Submission ID: ${action.executionResult.submissionId}`}
              </span>
            </div>
            {typeof action.executionResult.gateway === "string" && (
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-emerald-200">
                {action.executionResult.gateway}
              </span>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      {isPending && (
        <div className="px-5 py-3 bg-[#FAF9F6] border-t border-[#E7E5E0] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleReject}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5E0] bg-white hover:bg-stone-100 text-xs font-medium text-[#57534E] transition cursor-pointer disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" />
            Reject
          </button>

          {action.toolName === "pay_bill" ? (
            !showTwoStep ? (
              <button
                type="button"
                onClick={() => setShowTwoStep(true)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium shadow-xs transition cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Review & Verify Payment (Step 1/2)
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleApprove}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                Confirm & Execute Payment
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              Approve & Execute
            </button>
          )}
        </div>
      )}
    </div>
  );
}
