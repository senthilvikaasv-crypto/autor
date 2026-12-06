"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, Eye, EyeOff, Save, ShieldCheck, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type {
  MaskedVaultData,
  SystemSettingsDTO,
  VaultData,
} from "@/lib/types";

const FIELD_LABELS: Array<{
  key: keyof VaultData;
  label: string;
  helper: string;
}> = [
  {
    key: "fullName",
    label: "Full Legal Name",
    helper: "Used for lease renewals, claims, and official correspondence",
  },
  {
    key: "email",
    label: "Primary Email",
    helper: "Personal identity contact for verified forms",
  },
  {
    key: "phone",
    label: "Mobile Phone",
    helper: "Masked by Privacy Shield before any LLM prompt",
  },
  {
    key: "address",
    label: "Residential Address",
    helper: "Mapped to apartment lease and utility forms",
  },
  {
    key: "emergencyContact",
    label: "Emergency Contact",
    helper: "Mapped to medical and tenancy forms",
  },
  {
    key: "governmentId",
    label: "Government ID (PAN / National ID)",
    helper: "Encrypted at rest; strictly redacted from LLM prompts",
  },
  {
    key: "insurancePolicyId",
    label: "Insurance Policy ID",
    helper: "Used when preparing health or travel claim forms",
  },
  {
    key: "billingPreference",
    label: "Masked Billing Preference",
    helper: "Preferred payment mandate reference",
  },
];

export default function VaultPage() {
  const [settings, setSettings] = useState<SystemSettingsDTO | null>(null);
  const [masked, setMasked] = useState<MaskedVaultData | null>(null);
  const [revealedData, setRevealedData] = useState<VaultData | null>(null);
  const [piiTotal, setPiiTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string>("");

  const loadData = useCallback(async (reveal = false) => {
    try {
      const [dashRes, vaultRes] = await Promise.all([
        fetch("/api/dashboard", { cache: "no-store" }),
        fetch(`/api/vault${reveal ? "?reveal=true" : ""}`, {
          cache: "no-store",
        }),
      ]);
      if (dashRes.ok) {
        const d = await dashRes.json();
        setSettings(d.settings);
        setPiiTotal(d.kpis?.piiMaskedTotal || 0);
        setPendingCount(d.kpis?.pendingApprovals || 0);
      }
      if (vaultRes.ok) {
        const v = await vaultRes.json();
        setMasked(v.masked);
        setRevealedData(v.data);
        setUpdatedAt(v.updatedAt);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  async function toggleReveal() {
    if (revealedData) {
      setRevealedData(null);
    } else {
      await loadData(true);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!revealedData) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/vault", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(revealedData),
      });
      const json = await res.json();
      if (res.ok) {
        setMasked(json.masked);
        setRevealedData(json.data);
        setUpdatedAt(json.updatedAt);
        setStatusMsg("Personal Vault encrypted with AES-256-GCM and saved.");
      } else {
        setStatusMsg(json.error || "Failed to save vault.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      settings={settings}
      piiMaskedTotal={piiTotal}
      pendingCount={pendingCount}
      onRefresh={() => loadData(Boolean(revealedData))}
    >
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <Lock className="w-4 h-4 text-emerald-700" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-[#1C1917]">
                  Encrypted Personal Vault
                </h1>
                <p className="text-xs text-[#57534E]">
                  AES-256-GCM encrypted at rest • Decrypted in memory ONLY when
                  filling human-approved forms.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              AES-256-GCM Active
            </span>
            <button
              type="button"
              onClick={toggleReveal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F6] hover:bg-[#F4F2ED] text-xs font-medium text-[#1C1917] cursor-pointer"
            >
              {revealedData ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Lock & Mask Fields
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Unlock to View & Edit
                </>
              )}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900">
            {statusMsg}
          </div>
        )}

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#78716C]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading encrypted vault...
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="rounded-2xl bg-white border border-[#E7E5E0] p-6 shadow-xs space-y-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FIELD_LABELS.map((field) => (
                <div
                  key={field.key}
                  className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F6] p-3.5"
                >
                  <label className="block text-xs font-semibold text-[#1C1917] mb-0.5">
                    {field.label}
                  </label>
                  <p className="text-[11px] text-[#78716C] mb-2">
                    {field.helper}
                  </p>
                  {revealedData ? (
                    <input
                      type="text"
                      value={revealedData[field.key]}
                      onChange={(e) =>
                        setRevealedData({
                          ...revealedData,
                          [field.key]: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-[#D6D3CD] bg-white px-3 py-1.5 text-xs text-[#1C1917] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/15"
                    />
                  ) : (
                    <div className="font-mono text-xs px-3 py-1.5 rounded-lg bg-white border border-[#E7E5E0] text-[#57534E]">
                      {masked ? masked[field.key] : "••••••••"}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E7E5E0]">
              <span className="text-[11px] text-[#78716C]">
                Last encrypted update:{" "}
                {updatedAt
                  ? new Date(updatedAt).toLocaleString("en-IN")
                  : "Just now"}
              </span>

              {revealedData && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1917] hover:bg-[#292524] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Encrypt & Save Vault
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
