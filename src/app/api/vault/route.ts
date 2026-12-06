import { NextResponse } from "next/server";
import { ensureVaultRecord, updateVaultRecord } from "@/lib/vault";
import type { VaultData } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const reveal = searchParams.get("reveal") === "true";

    const vault = await ensureVaultRecord();
    return NextResponse.json({
      masked: vault.masked,
      data: reveal ? vault.data : null,
      encryption: "AES-256-GCM",
      updatedAt: vault.updatedAt,
    });
  } catch (error) {
    console.error("Vault GET error:", error);
    return NextResponse.json(
      { error: "Failed to read Personal Vault." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as Partial<VaultData>;
    const current = await ensureVaultRecord();

    const nextData: VaultData = {
      fullName: String(body.fullName ?? current.data.fullName).trim(),
      email: String(body.email ?? current.data.email).trim(),
      phone: String(body.phone ?? current.data.phone).trim(),
      address: String(body.address ?? current.data.address).trim(),
      emergencyContact: String(
        body.emergencyContact ?? current.data.emergencyContact
      ).trim(),
      governmentId: String(body.governmentId ?? current.data.governmentId).trim(),
      billingPreference: String(
        body.billingPreference ?? current.data.billingPreference
      ).trim(),
      insurancePolicyId: String(
        body.insurancePolicyId ?? current.data.insurancePolicyId
      ).trim(),
    };

    const updated = await updateVaultRecord(nextData, "human");
    return NextResponse.json({
      ok: true,
      masked: updated.masked,
      data: updated.data,
      encryption: "AES-256-GCM",
      updatedAt: updated.updatedAt,
    });
  } catch (error) {
    console.error("Vault PUT error:", error);
    return NextResponse.json(
      { error: "Failed to update Personal Vault." },
      { status: 500 }
    );
  }
}
