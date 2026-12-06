"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ScrollText,
  Download,
  ShieldCheck,
  Loader2,
  Filter,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { AuditLogDTO, SystemSettingsDTO } from "@/lib/types";

const EVENT_FILTERS = [
  "all",
  "TRIAGE_RUN",
  "PII_REDACTION",
  "TOOL_CALL",
  "APPROVAL_GRANTED",
  "ACTION_REJECTED",
  "GUARDRAIL_BLOCK",
  "VAULT_ACCESS",
  "CHAT_COMMAND",
];

export default function AuditLogPage() {
  const [settings, setSettings] = useState<SystemSettingsDTO | null>(null);
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [piiTotal, setPiiTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [eventFilter, setEventFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [dashRes, auditRes] = await Promise.all([
        fetch("/api/dashboard", { cache: "no-store" }),
        fetch(`/api/audit?eventType=${encodeURIComponent(eventFilter)}`, {
          cache: "no-store",
        }),
      ]);
      if (dashRes.ok) {
        const d = await dashRes.json();
        setSettings(d.settings);
        setPiiTotal(d.kpis?.piiMaskedTotal || 0);
        setPendingCount(d.kpis?.pendingApprovals || 0);
      }
      if (auditRes.ok) {
        const a = await auditRes.json();
        setLogs(a.logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, [eventFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const badgeClass = (eventType: string) => {
    switch (eventType) {
      case "APPROVAL_GRANTED":
      case "EXECUTION_SUCCESS":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
      case "PII_REDACTION":
        return "bg-teal-50 text-teal-800 border-teal-200";
      case "GUARDRAIL_BLOCK":
      case "ACTION_REJECTED":
        return "bg-rose-50 text-rose-800 border-rose-200";
      case "TOOL_CALL":
      case "TRIAGE_RUN":
        return "bg-amber-50 text-amber-800 border-amber-200";
      default:
        return "bg-stone-100 text-stone-700 border-stone-200";
    }
  };

  return (
    <AppShell
      settings={settings}
      piiMaskedTotal={piiTotal}
      pendingCount={pendingCount}
      onRefresh={loadData}
    >
      <div className="space-y-6">
        <div className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#F4F2ED] border border-[#E7E5E0] flex items-center justify-center">
              <ScrollText className="w-4 h-4 text-[#1C1917]" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[#1C1917]">
                Immutable Audit Log
              </h1>
              <p className="text-xs text-[#57534E]">
                Chronological ledger of every agent decision, tool call, PII
                redaction count, and human approval.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] px-2.5 py-1.5 text-xs">
              <Filter className="w-3.5 h-3.5 text-[#78716C]" />
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#1C1917] focus:outline-none"
              >
                {EVENT_FILTERS.map((f) => (
                  <option key={f} value={f}>
                    {f === "all" ? "All Events" : f}
                  </option>
                ))}
              </select>
            </div>

            <a
              href="/api/audit?download=1"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </a>
          </div>
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#78716C]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading audit ledger...
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-2xl bg-white border border-dashed border-[#D6D3CD] p-10 text-center text-xs text-[#78716C]">
            No audit records found for this filter.
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-[#E7E5E0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#E7E5E0] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Tool / Tier</th>
                    <th className="py-3 px-4">PII Masked</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5E0] text-xs">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAF9F6]/70">
                      <td className="py-3 px-4 font-mono text-[11px] text-[#78716C] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="py-3 px-4 capitalize font-medium text-[#44403C]">
                        {log.actor}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${badgeClass(
                            log.eventType
                          )}`}
                        >
                          {log.eventType}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#57534E] whitespace-nowrap">
                        {log.toolName
                          ? `${log.toolName} (T${log.tier ?? 0})`
                          : "—"}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.piiRedactedCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <ShieldCheck className="w-3 h-3" />
                            {log.piiRedactedCount}
                          </span>
                        ) : (
                          <span className="text-[#A8A29E]">0</span>
                        )}
                      </td>
                      <td className="py-3 px-4 capitalize text-[#57534E]">
                        {log.approvalStatus || "—"}
                      </td>
                      <td className="py-3 px-4 text-[#1C1917] max-w-md">
                        {log.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
