"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  IndianRupee,
  ShieldCheck,
  Clock,
  Sparkles,
  Inbox,
  Loader2,
  CalendarClock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ActionCard } from "@/components/ActionCard";
import { ChatCommandBar } from "@/components/ChatCommandBar";
import { InboxCalendarDrawer } from "@/components/InboxCalendarDrawer";
import type {
  ActionItemDTO,
  BriefingDTO,
  ChatMessageDTO,
  DashboardKPIs,
  SystemSettingsDTO,
} from "@/lib/types";

interface DashboardResponse {
  settings: SystemSettingsDTO;
  briefing: BriefingDTO | null;
  actions: ActionItemDTO[];
  kpis: DashboardKPIs;
  emails: Array<{
    id: string;
    fromName: string;
    fromEmail: string;
    subject: string;
    snippet: string;
    category: string;
    isUnread: boolean;
    receivedAt: string;
    piiMaskedCount: number;
  }>;
  calendarEvents: Array<{
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    location: string | null;
    source: string;
  }>;
  chatMessages: ChatMessageDTO[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"pending" | "history" | "all">("pending");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as DashboardResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const actions = data?.actions || [];
  const pendingActions = actions.filter((a) => a.status === "pending");
  const historyActions = actions.filter((a) => a.status !== "pending");
  const visibleActions =
    filter === "pending"
      ? pendingActions
      : filter === "history"
      ? historyActions
      : actions;

  const kpis = data?.kpis || {
    tasksHandled: 0,
    moneyProtectedOrRecovered: 0,
    piiMaskedTotal: 0,
    pendingApprovals: 0,
  };

  return (
    <AppShell
      settings={data?.settings || null}
      piiMaskedTotal={kpis.piiMaskedTotal}
      pendingCount={kpis.pendingApprovals}
      onRefresh={loadDashboard}
    >
      {loading && !data ? (
        <div className="flex items-center justify-center py-24 text-sm text-[#78716C] gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Initializing Steward workspace...
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#E7E5E0] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#78716C] mb-1.5">
                <span>Tasks Handled</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-semibold text-[#1C1917]">
                {kpis.tasksHandled}
              </div>
              <div className="text-[11px] text-[#78716C] mt-1">
                Approved & executed cleanly
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E7E5E0] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#78716C] mb-1.5">
                <span>Money Protected / Recovered</span>
                <IndianRupee className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-semibold text-[#1C1917]">
                ₹{kpis.moneyProtectedOrRecovered.toLocaleString("en-IN")}
              </div>
              <div className="text-[11px] text-[#78716C] mt-1">
                Refunds chased, bills & threats guarded
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E7E5E0] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#78716C] mb-1.5">
                <span>PII Masked</span>
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-semibold text-[#1C1917]">
                {kpis.piiMaskedTotal}
              </div>
              <div className="text-[11px] text-[#78716C] mt-1">
                Cards, IDs & phones redacted pre-LLM
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#E7E5E0] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[#78716C] mb-1.5">
                <span>Pending Approvals</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-semibold text-[#1C1917]">
                {kpis.pendingApprovals}
              </div>
              <div className="text-[11px] text-[#78716C] mt-1">
                Awaiting human-in-the-loop review
              </div>
            </div>
          </section>

          {/* Morning Briefing */}
          <section className="rounded-2xl bg-white border border-[#E7E5E0] p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-amber-700" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#1C1917]">
                    Morning Briefing
                  </h2>
                  <p className="text-[11px] text-[#78716C]">
                    {data?.briefing
                      ? `Generated via ${data.briefing.engine} • Scanned ${data.briefing.emailsScanned} emails`
                      : "Ready to scan unread emails and calendar conflicts"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] hover:bg-[#F4F2ED] text-xs font-medium text-[#44403C] cursor-pointer"
              >
                <Inbox className="w-3.5 h-3.5" />
                Inspect Inbox ({data?.emails.length || 0}) & Calendar (
                {data?.calendarEvents.length || 0})
              </button>
            </div>

            {data?.briefing ? (
              <div className="space-y-2.5">
                <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed">
                  {data.briefing.summary}
                </p>
                {data.briefing.highlights.length > 0 && (
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                    {data.briefing.highlights.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-[#44403C] bg-[#FAF9F6] border border-[#E7E5E0] rounded-xl px-3 py-2 flex items-start gap-2"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-600 mt-1.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-[#FAF9F6] border border-dashed border-[#D6D3CD] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-[#57534E]">
                  <CalendarClock className="w-4 h-4 text-[#78716C]" />
                  <span>
                    {data?.emails.filter((e) => e.isUnread).length || 0} unread
                    inbox items and {data?.calendarEvents.length || 0} calendar
                    events loaded. Click <strong>Run Morning Triage</strong> in
                    the top bar to generate your briefing and approval queue.
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Natural Language Command Bar */}
          <ChatCommandBar
            messages={data?.chatMessages || []}
            onCommandExecuted={loadDashboard}
          />

          {/* Action Queue */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#1C1917]">
                  Action Queue
                </h2>
                <p className="text-xs text-[#78716C]">
                  Review Steward&apos;s reasoning, edit drafts or mapped form
                  fields, and authorize execution.
                </p>
              </div>

              <div className="inline-flex items-center rounded-xl bg-[#F4F2ED] p-1 border border-[#E7E5E0]">
                <button
                  type="button"
                  onClick={() => setFilter("pending")}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                    filter === "pending"
                      ? "bg-white text-[#1C1917] shadow-xs"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  Pending ({pendingActions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("history")}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                    filter === "history"
                      ? "bg-white text-[#1C1917] shadow-xs"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  History ({historyActions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                    filter === "all"
                      ? "bg-white text-[#1C1917] shadow-xs"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  All ({actions.length})
                </button>
              </div>
            </div>

            {visibleActions.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-[#D6D3CD] p-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#44403C]">
                  {filter === "pending"
                    ? "No pending approvals right now."
                    : "No actions match this filter."}
                </p>
                <p className="text-xs text-[#78716C]">
                  Click <strong>Run Morning Triage</strong> above or type a
                  request in the Chief of Staff Command Bar.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {visibleActions.map((action) => (
                  <ActionCard
                    key={action.id}
                    action={action}
                    settings={data?.settings || null}
                    onUpdated={loadDashboard}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <InboxCalendarDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        emails={data?.emails || []}
        calendarEvents={data?.calendarEvents || []}
        mode={data?.settings?.mode || "sandbox"}
      />
    </AppShell>
  );
}
