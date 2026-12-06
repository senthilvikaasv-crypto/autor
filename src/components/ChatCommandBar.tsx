"use client";

import React, { useState } from "react";
import {
  Send,
  TerminalSquare,
  Loader2,
  ShieldCheck,
  Wrench,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { ChatMessageDTO } from "@/lib/types";

interface ChatCommandBarProps {
  messages: ChatMessageDTO[];
  onCommandExecuted: () => Promise<void> | void;
}

const SUGGESTIONS = [
  "Chase my flight refund and find a 30-min slot for the dentist tomorrow afternoon",
  "Pay my overdue electricity bill",
  "Autofill my lease renewal form from the vault",
];

export function ChatCommandBar({
  messages,
  onCommandExecuted,
}: ChatCommandBarProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function submitPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setErrorMsg(null);
    setExpanded(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Command failed.");
      } else {
        setInput("");
        await onCommandExecuted();
      }
    } catch {
      setErrorMsg("Network error sending command.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-[#E7E5E0] shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#E7E5E0] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TerminalSquare className="w-4 h-4 text-[#1C1917]" />
          <h2 className="text-sm font-semibold text-[#1C1917]">
            Chief of Staff Command Bar
          </h2>
          <span className="text-[11px] text-[#78716C] hidden sm:inline">
            Natural language commands invoke the same privacy-shielded HITL pipeline
          </span>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
          >
            {expanded ? "Hide Thread" : `Show Thread (${messages.length})`}
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Conversation History */}
      {expanded && messages.length > 0 && (
        <div className="p-4 max-h-72 overflow-y-auto space-y-3 bg-white border-b border-[#E7E5E0]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-3xl rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-[#1C1917] text-white"
                    : "bg-[#FAF9F6] border border-[#E7E5E0] text-[#1C1917]"
                }`}
              >
                {m.content}

                {m.role === "assistant" && m.toolCalls.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[#E7E5E0] flex flex-wrap items-center gap-1.5">
                    {m.toolCalls.map((tc, idx) => (
                      <span
                        key={`${m.id}-tc-${idx}`}
                        className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-md bg-white border border-[#E7E5E0] text-[#57534E]"
                      >
                        <Wrench className="w-2.5 h-2.5" />
                        {tc.tool} (T{tc.tier})
                      </span>
                    ))}
                    {m.piiMaskedCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        {m.piiMaskedCount} PII masked
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Command Input */}
      <div className="p-4 space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPrompt(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Ask Steward... e.g. "Chase my flight refund and find a 30-min slot for the dentist tomorrow afternoon"'
            className="flex-1 rounded-xl border border-[#E7E5E0] bg-[#FAF9F6] px-3.5 py-2.5 text-xs sm:text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/15 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium transition cursor-pointer disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            Send
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[#78716C] mr-1">Try:</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={sending}
              onClick={() => submitPrompt(s)}
              className="text-[11px] px-2.5 py-1 rounded-full bg-[#F4F2ED] hover:bg-[#E7E5E0] text-[#44403C] transition cursor-pointer disabled:opacity-50 text-left"
            >
              {s}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}
      </div>
    </section>
  );
}
