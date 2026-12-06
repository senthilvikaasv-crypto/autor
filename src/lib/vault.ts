import { prisma } from "./prisma";
import { decryptJson, encryptJson } from "./crypto";
import { maskFieldValue } from "./privacy";
import type { MaskedVaultData, VaultData } from "./types";

export const DEFAULT_VAULT_DATA: VaultData = {
  fullName: "Aarav Mehta",
  email: "aarav.mehta@example.com",
  phone: "+91 98201 44589",
  address: "Flat 402, Greenview Residency, Indiranagar, Bengaluru 560038",
  emergencyContact: "Priya Mehta (+91 98201 77102)",
  governmentId: "ABCPM4821K",
  billingPreference: "HDFC Platinum Visa •••• 9012 (UPI Autopay Backup)",
  insurancePolicyId: "SH-IND-2026-994120",
};

export function buildMaskedVault(data: VaultData): MaskedVaultData {
  return {
    fullName: maskFieldValue(data.fullName, 3),
    email: maskFieldValue(data.email, 4),
    phone: maskFieldValue(data.phone, 4),
    address: maskFieldValue(data.address, 6),
    emergencyContact: maskFieldValue(data.emergencyContact, 4),
    governmentId: maskFieldValue(data.governmentId, 4),
    billingPreference: maskFieldValue(data.billingPreference, 4),
    insurancePolicyId: maskFieldValue(data.insurancePolicyId, 4),
  };
}

export async function ensureVaultRecord(): Promise<{
  data: VaultData;
  masked: MaskedVaultData;
  updatedAt: string;
}> {
  const existing = await prisma.personalVault.findUnique({
    where: { id: "default" },
  });

  if (!existing) {
    const encrypted = encryptJson(DEFAULT_VAULT_DATA);
    const masked = buildMaskedVault(DEFAULT_VAULT_DATA);
    const created = await prisma.personalVault.create({
      data: {
        id: "default",
        encryptedData: encrypted.encryptedData,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedSummary: JSON.stringify(masked),
      },
    });
    return {
      data: DEFAULT_VAULT_DATA,
      masked,
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  try {
    const data = decryptJson<VaultData>(
      existing.encryptedData,
      existing.iv,
      existing.authTag
    );
    const masked = buildMaskedVault(data);
    return {
      data,
      masked,
      updatedAt: existing.updatedAt.toISOString(),
    };
  } catch {
    // Re-seed default encrypted vault if encryption key changed
    const encrypted = encryptJson(DEFAULT_VAULT_DATA);
    const masked = buildMaskedVault(DEFAULT_VAULT_DATA);
    const updated = await prisma.personalVault.update({
      where: { id: "default" },
      data: {
        encryptedData: encrypted.encryptedData,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedSummary: JSON.stringify(masked),
      },
    });
    return {
      data: DEFAULT_VAULT_DATA,
      masked,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}

export async function updateVaultRecord(
  nextData: VaultData,
  actor: "human" | "system" = "human"
): Promise<{
  data: VaultData;
  masked: MaskedVaultData;
  updatedAt: string;
}> {
  const encrypted = encryptJson(nextData);
  const masked = buildMaskedVault(nextData);

  const saved = await prisma.personalVault.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      maskedSummary: JSON.stringify(masked),
    },
    update: {
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      maskedSummary: JSON.stringify(masked),
    },
  });

  await prisma.auditLog.create({
    data: {
      actor,
      eventType: "VAULT_ACCESS",
      approvalStatus: "approved",
      summary: "Personal Vault updated and re-encrypted at rest (AES-256-GCM).",
      details: JSON.stringify({
        fieldsUpdated: Object.keys(nextData),
        encryption: "AES-256-GCM",
      }),
    },
  });

  return {
    data: nextData,
    masked,
    updatedAt: saved.updatedAt.toISOString(),
  };
}
