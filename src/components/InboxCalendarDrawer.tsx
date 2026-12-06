"use client";

import React from "react";
import { X, Mail, Calendar, ShieldCheck, MapPin } from "lucide-react";

interface InboxEmailPreview {
  id: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  snippet: string;
  category: string;
  isUnread: boolean;
  receivedAt: string;
  piiMaskedCount: number;
}

interface CalendarEventPreview {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  location: string | null;
  source: string;
}

interface InboxCalendarDrawerProps {
  open: boolean;
  onClose: () => void;
  emails: InboxEmailPreview[];
  calendarEvents: CalendarEventPreview[];
  mode: "sandbox" | "google";
}

export function InboxCalendarDrawer({
  open,
  onClose,
  emails,
  calendarEvents,
  mode,
}: InboxCalendarDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex justify-end">
      <div className="w-full max-w-2xl bg-[#FAF9F6] h-full shadow-2xl border-l border-[#E7E5E0] flex flex-col">
        <div className="px-6 py-4 bg-white border-b border-[#E7E5E0] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1C1917]">
              {mode === "google"
                ? "Live Google Inbox & Calendar Feed"
                : "Demo Sandbox Inbox & Calendar"}
            </h2>
            <p className="text-xs text-[#78716C]">
              All subjects & snippets shown below are pre-scanned by Privacy Shield.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F4F2ED] text-[#57534E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Inbox */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-3 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              Inbox Messages ({emails.length})
            </h3>
            <div className="space-y-2.5">
              {emails.map((email) => (
                <div
                  key={email.id}
                  className="rounded-xl bg-white border border-[#E7E5E0] p-3.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#1C1917]">
                      {email.fromName}{" "}
                      <span className="font-normal text-[#78716C]">
                        &lt;{email.fromEmail}&gt;
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {email.piiMaskedCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          {email.piiMaskedCount} PII
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                          email.isUnread
                            ? "bg-amber-100 text-amber-800"
                            : "bg-stone-100 text-stone-600"
                        }`}
                      >
                        {email.isUnread ? "Unread" : "Handled"}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs font-medium text-[#1C1917]">
                    {email.subject}
                  </div>
                  <p className="text-xs text-[#57534E]">{email.snippet}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Calendar */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-3 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Upcoming Calendar Events ({calendarEvents.length})
            </h3>
            <div className="space-y-2.5">
              {calendarEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-white border border-[#E7E5E0] p-3.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1C1917]">
                      {ev.title}
                    </div>
                    <div className="text-xs text-[#57534E] mt-0.5">
                      {new Date(ev.startTime).toLocaleString("en-IN", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      –{" "}
                      {new Date(ev.endTime).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                    {ev.location && (
                      <div className="text-[11px] text-[#78716C] mt-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {ev.location}
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F4F2ED] text-[#57534E] capitalize">
                    {ev.source}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
