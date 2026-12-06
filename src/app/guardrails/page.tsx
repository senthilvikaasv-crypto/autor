"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Sliders,
  ShieldAlert,
  Plus,
  X,
  Save,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { SystemSettingsDTO, ToolName, TrustTier } from "@/lib/types";

const TOOL_DESCRIPTIONS: Array<{
  name: ToolName;
  label: string;
  desc: string;
}> = [
  {
    name: "read_inbox_emails",
    label: "Read Inbox Emails",
    desc: "Scans unread messages after Privacy Shield PII redaction",
  },
  {
    name: "check_calendar_availability",
    label: "Check Calendar Availability",
    desc: "Detects schedule overlaps and open appointment slots",
  },
  {
    name: "create_calendar_event",
    label: "Create Calendar Event",
    desc: "Schedules new appointments on primary calendar",
  },
  {
    name: "draft_and_send_refund_email",
    label: "Draft & Send Refund Email",
    desc: "Sends refund follow-up or dispute emails externally",
  },
  {
    name: "autofill_form",
    label: "Autofill Form from Vault",
    desc: "Maps Personal Vault attributes into external claim/lease forms",
  },
  {
    name: "pay_bill",
    label: "Pay Bill (Financial Guardrail)",
    desc: "Executes payments through Stripe Test Mode / Mock Gateway",
  },
];

export default function GuardrailsPage() {
  const [settings, setSettings] = useState<SystemSettingsDTO | null>(null);
  const [piiTotal, setPiiTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [maxTxCap, setMaxTxCap] = useState(5000);
  const [monthlyCap, setMonthlyCap] = useState(25000);
  const [blockedDomains, setBlockedDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState("");
  const [toolTiers, setToolTiers] = useState<Record<ToolName, TrustTier>>({
    read_inbox_emails: 0,
    check_calendar_availability: 0,
    create_calendar_event: 1,
    draft_and_send_refund_email: 1,
    autofill_form: 1,
    pay_bill: 2,
  });

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        const s = d.settings as SystemSettingsDTO;
        setSettings(s);
        setMaxTxCap(s.maxAutoApproveAmount);
        setMonthlyCap(s.monthlySpendingCap);
        setBlockedDomains(s.blockedDomains);
        setToolTiers(s.toolTiers);
        setPiiTotal(d.kpis?.piiMaskedTotal || 0);
        setPendingCount(d.kpis?.pendingApprovals || 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function addDomain() {
    const cleaned = newDomain.trim().toLowerCase();
    if (!cleaned || blockedDomains.includes(cleaned)) return;
    setBlockedDomains([...blockedDomains, cleaned]);
    setNewDomain("");
  }

  function removeDomain(domain: string) {
    setBlockedDomains(blockedDomains.filter((d) => d !== domain));
  }

  async function handleSave() {
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxAutoApproveAmount: maxTxCap,
          monthlySpendingCap: monthlyCap,
          blockedDomains,
          toolTiers,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setSettings(json.settings);
        setSavedMsg("Guardrails & budget policies saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  const spent = settings?.monthlySpent || 0;
  const pct = monthlyCap > 0 ? Math.min(100, Math.round((spent / monthlyCap) * 100)) : 0;

  return (
    <AppShell
      settings={settings}
      piiMaskedTotal={piiTotal}
      pendingCount={pendingCount}
      onRefresh={loadData}
    >
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-amber-700" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[#1C1917]">
                Guardrails & Budget Controls
              </h1>
              <p className="text-xs text-[#57534E]">
                Configure hard financial caps, blocked domains, and per-tool HITL
                trust tiers.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Save Guardrails
          </button>
        </div>

        {savedMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {savedMsg}
          </div>
        )}

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#78716C]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading guardrail configuration...
          </div>
        ) : (
          <>
            {/* Financial Caps */}
            <section className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs space-y-5">
              <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700" />
                Financial Safety Limits
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Max Per-Transaction Cap
                    </span>
                    <span className="font-mono font-semibold text-amber-800">
                      ₹{maxTxCap.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={25000}
                    step={500}
                    value={maxTxCap}
                    onChange={(e) => setMaxTxCap(Number(e.target.value))}
                    className="w-full accent-[#1C1917]"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={maxTxCap}
                      onChange={(e) => setMaxTxCap(Number(e.target.value))}
                      className="w-32 rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1 text-xs font-mono"
                    />
                    <span className="text-[11px] text-[#78716C]">
                      Transactions above this cap are flagged & strictly require
                      2-step confirmation.
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Monthly Spending Cap
                    </span>
                    <span className="font-mono font-semibold text-[#1C1917]">
                      ₹{monthlyCap.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2000}
                    max={100000}
                    step={1000}
                    value={monthlyCap}
                    onChange={(e) => setMonthlyCap(Number(e.target.value))}
                    className="w-full accent-[#1C1917]"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={monthlyCap}
                      onChange={(e) => setMonthlyCap(Number(e.target.value))}
                      className="w-32 rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1 text-xs font-mono"
                    />
                    <span className="text-[11px] text-[#78716C]">
                      Any payment exceeding the monthly budget is automatically
                      blocked.
                    </span>
                  </div>
                </div>
              </div>

              {/* Monthly Spend Bar */}
              <div className="rounded-xl bg-[#FAF9F6] border border-[#E7E5E0] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#44403C]">
                    Current Monthly Spend Utilization
                  </span>
                  <span className="font-mono font-semibold text-[#1C1917]">
                    ₹{spent.toLocaleString("en-IN")} / ₹
                    {monthlyCap.toLocaleString("en-IN")} ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#E7E5E0] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct > 85 ? "bg-rose-600" : "bg-emerald-600"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* Blocked Domains */}
            <section className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C1917]">
                  Blocked Domains Policy
                </h2>
                <p className="text-xs text-[#78716C]">
                  Emails or payment payees matching these domains are
                  automatically quarantined and logged.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="e.g. suspicious-billing.net"
                  className="flex-1 rounded-xl border border-[#E7E5E0] bg-[#FAF9F6] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={addDomain}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E7E5E0] bg-[#FAF9F6] hover:bg-[#F4F2ED] text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Domain
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {blockedDomains.map((domain) => (
                  <span
                    key={domain}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-mono text-rose-900"
                  >
                    {domain}
                    <button
                      type="button"
                      onClick={() => removeDomain(domain)}
                      className="hover:text-rose-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </section>

            {/* Per-Tool Trust Tiers */}
            <section className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1C1917]">
                  Tiered Trust Matrix (Per-Tool Autonomy)
                </h2>
                <p className="text-xs text-[#78716C]">
                  Control whether each tool executes autonomously (Tier 0),
                  requires 1-click approval (Tier 1), or requires 2-step
                  confirmation (Tier 2).
                </p>
              </div>

              <div className="divide-y divide-[#E7E5E0] border border-[#E7E5E0] rounded-xl overflow-hidden">
                {TOOL_DESCRIPTIONS.map((tool) => (
                  <div
                    key={tool.name}
                    className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#1C1917] flex items-center gap-2">
                        <span>{tool.label}</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F4F2ED] text-[#57534E]">
                          {tool.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#78716C] mt-0.5">
                        {tool.desc}
                      </p>
                    </div>

                    <select
                      value={toolTiers[tool.name] ?? 1}
                      onChange={(e) =>
                        setToolTiers({
                          ...toolTiers,
                          [tool.name]: Number(e.target.value) as TrustTier,
                        })
                      }
                      className="rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#1C1917]"
                    >
                      <option value={0}>Tier 0 — Auto</option>
                      <option value={1}>Tier 1 — 1-Click Approval</option>
                      <option value={2}>Tier 2 — 2-Step Guardrail</option>
                    </select>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
