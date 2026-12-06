"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck,
  Sparkles,
  RotateCcw,
  LayoutDashboard,
  Lock,
  Sliders,
  ScrollText,
  Globe,
  FlaskConical,
  Loader2,
  ExternalLink,
  Unplug,
} from "lucide-react";
import type { AppMode, SystemSettingsDTO } from "@/lib/types";

interface AppShellProps {
  children: React.ReactNode;
  settings: SystemSettingsDTO | null;
  piiMaskedTotal: number;
  pendingCount?: number;
  onRefresh?: () => Promise<void> | void;
  onTriageComplete?: (message: string) => void;
  onModeChanged?: () => Promise<void> | void;
}

export function AppShell({
  children,
  settings,
  piiMaskedTotal,
  pendingCount = 0,
  onRefresh,
  onTriageComplete,
  onModeChanged,
}: AppShellProps) {
  const pathname = usePathname();
  const [triageLoading, setTriageLoading] = useState(false);
  const [seedLoading, setSeedLoading] = useState(false);
  const [modeLoading, setModeLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const mode: AppMode = settings?.mode || "sandbox";

  async function handleRunTriage() {
    setTriageLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/triage", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBannerMsg(data.error || "Morning Triage failed.");
      } else {
        const msg = `Morning Triage complete (${data.engine}): ${data.createdActions?.length || 0} action(s) queued, ${data.piiMaskedTotal || 0} PII fields masked.`;
        setBannerMsg(msg);
        if (onTriageComplete) onTriageComplete(msg);
        if (onRefresh) await onRefresh();
      }
    } catch {
      setBannerMsg("Network error while running Morning Triage.");
    } finally {
      setTriageLoading(false);
    }
  }

  async function handleResetDemo() {
    setSeedLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetVault: false }),
      });
      const data = await res.json();
      if (res.ok) {
        setBannerMsg(
          "Demo Sandbox reset: 4 scenarios + calendar conflicts ready. Click Run Morning Triage."
        );
        if (onRefresh) await onRefresh();
      } else {
        setBannerMsg(data.error || "Failed to reset demo data.");
      }
    } catch {
      setBannerMsg("Failed to reset demo data.");
    } finally {
      setSeedLoading(false);
    }
  }

  async function handleSwitchMode(nextMode: AppMode) {
    if (nextMode === mode) return;
    setModeLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: nextMode }),
      });
      if (res.ok) {
        if (onModeChanged) await onModeChanged();
        if (onRefresh) await onRefresh();
      }
    } finally {
      setModeLoading(false);
    }
  }

  async function handleDisconnectGoogle() {
    setModeLoading(true);
    try {
      await fetch("/api/auth/google/disconnect", { method: "POST" });
      if (onRefresh) await onRefresh();
    } finally {
      setModeLoading(false);
    }
  }

  const navItems = [
    {
      href: "/",
      label: "Action Queue",
      icon: LayoutDashboard,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { href: "/vault", label: "Personal Vault", icon: Lock },
    { href: "/guardrails", label: "Guardrails & Budget", icon: Sliders },
    { href: "/audit", label: "Audit Log", icon: ScrollText },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#1C1917]">
      {/* Executive Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5E0] bg-white/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            {/* Brand */}
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#1C1917] text-white flex items-center justify-center shadow-sm font-semibold tracking-tight">
                S
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-base tracking-tight text-[#1C1917]">
                    Steward
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F4F2ED] text-[#57534E] border border-[#E7E5E0]">
                    Chief of Staff
                  </span>
                </div>
                <p className="text-xs text-[#78716C] hidden sm:block">
                  Privacy-shielded personal operations with tiered HITL guardrails
                </p>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Privacy Shield Active Badge */}
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium"
                title="All inbound text is scanned and PII is tokenized before LLM inference"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  Privacy Shield Active:{" "}
                  <strong className="font-semibold">{piiMaskedTotal}</strong>{" "}
                  sensitive fields masked
                </span>
              </div>

              {/* Dual Mode Toggle */}
              <div className="inline-flex items-center rounded-lg bg-[#F4F2ED] p-0.5 border border-[#E7E5E0]">
                <button
                  type="button"
                  disabled={modeLoading}
                  onClick={() => handleSwitchMode("sandbox")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                    mode === "sandbox"
                      ? "bg-white text-[#1C1917] shadow-xs border border-[#E7E5E0]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                  Demo Sandbox
                </button>
                <button
                  type="button"
                  disabled={modeLoading}
                  onClick={() => handleSwitchMode("google")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                    mode === "google"
                      ? "bg-white text-[#1C1917] shadow-xs border border-[#E7E5E0]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-indigo-600" />
                  Live Google Mode
                </button>
              </div>

              {/* Reset Demo Data */}
              <button
                type="button"
                onClick={handleResetDemo}
                disabled={seedLoading || triageLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5E0] bg-white hover:bg-[#F4F2ED] text-xs font-medium text-[#44403C] transition cursor-pointer disabled:opacity-50"
              >
                {seedLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                Reset Demo Data
              </button>

              {/* Run Morning Triage */}
              <button
                type="button"
                onClick={handleRunTriage}
                disabled={triageLoading || seedLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium shadow-xs transition cursor-pointer disabled:opacity-60"
              >
                {triageLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                )}
                {triageLoading ? "Triaging..." : "Run Morning Triage"}
              </button>
            </div>
          </div>

          {/* Sub-Navigation */}
          <nav className="flex items-center gap-1 -mb-px overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap ${
                    active
                      ? "border-[#1C1917] text-[#1C1917]"
                      : "border-transparent text-[#78716C] hover:text-[#1C1917] hover:border-[#D6D3CD]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-amber-100 text-amber-800">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Live Google Mode Banner */}
      {mode === "google" && (
        <div className="bg-indigo-50 border-b border-indigo-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            {settings?.googleConnected ? (
              <>
                <div className="flex items-center gap-2 text-indigo-900">
                  <Globe className="w-4 h-4 text-indigo-600" />
                  <span>
                    Connected to Live Google Account:{" "}
                    <strong>{settings.googleEmail || "OAuth 2.0 Active"}</strong>{" "}
                    (Gmail & Calendar APIs active)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnectGoogle}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-100 font-medium cursor-pointer"
                >
                  <Unplug className="w-3 h-3" />
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-indigo-900">
                  <Globe className="w-4 h-4 text-indigo-600" />
                  <span>
                    {settings?.googleConfigured
                      ? "Live Google Mode is selected. Connect your Google account to read real Gmail & Calendar."
                      : "Live Google Mode requires GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env. Switch to Demo Sandbox for zero-setup testing."}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {settings?.googleConfigured && (
                    <a
                      href="/api/auth/google"
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 font-medium"
                    >
                      Connect Google OAuth
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("sandbox")}
                    className="px-2.5 py-1 rounded-md bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-100 font-medium cursor-pointer"
                  >
                    Use Demo Sandbox
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Status Toast Banner */}
      {bannerMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between text-xs text-emerald-900">
            <span>{bannerMsg}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-emerald-700 hover:text-emerald-950 font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>
    </div>
  );
}
