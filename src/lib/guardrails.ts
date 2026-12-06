import { prisma } from "./prisma";
import type {
  AppMode,
  PayBillPayload,
  SystemSettingsDTO,
  ToolName,
  TrustTier,
} from "./types";

export const DEFAULT_TOOL_TIERS: Record<ToolName, TrustTier> = {
  read_inbox_emails: 0,
  check_calendar_availability: 0,
  create_calendar_event: 1,
  draft_and_send_refund_email: 1,
  autofill_form: 1,
  pay_bill: 2,
};

export const DEFAULT_BLOCKED_DOMAINS = [
  "suspicious-offers.example",
  "crypto-airdrop.xyz",
  "urgent-wire-verify.net",
];

export async function getSystemSettings(): Promise<SystemSettingsDTO> {
  let row = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });

  if (!row) {
    row = await prisma.systemSettings.create({
      data: {
        id: "default",
        mode: "sandbox",
        maxAutoApproveAmount: 5000,
        monthlySpendingCap: 25000,
        monthlySpent: 4200,
        blockedDomains: JSON.stringify(DEFAULT_BLOCKED_DOMAINS),
        toolTiers: JSON.stringify(DEFAULT_TOOL_TIERS),
      },
    });
  }

  let blockedDomains: string[] = DEFAULT_BLOCKED_DOMAINS;
  try {
    blockedDomains = JSON.parse(row.blockedDomains);
  } catch {
    blockedDomains = DEFAULT_BLOCKED_DOMAINS;
  }

  let toolTiers: Record<ToolName, TrustTier> = { ...DEFAULT_TOOL_TIERS };
  try {
    toolTiers = { ...DEFAULT_TOOL_TIERS, ...JSON.parse(row.toolTiers) };
  } catch {
    toolTiers = { ...DEFAULT_TOOL_TIERS };
  }

  return {
    id: row.id,
    mode: (row.mode === "google" ? "google" : "sandbox") as AppMode,
    maxAutoApproveAmount: row.maxAutoApproveAmount,
    monthlySpendingCap: row.monthlySpendingCap,
    monthlySpent: row.monthlySpent,
    blockedDomains,
    toolTiers,
    googleConnected: Boolean(row.googleAccessToken || row.googleRefreshToken),
    googleEmail: row.googleEmail,
    googleConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface GuardrailEvaluation {
  allowed: boolean;
  requiresTwoStep: boolean;
  flag: string | null;
  reasons: string[];
  projectedMonthlySpent: number;
}

export function evaluatePayBillGuardrail(
  payload: PayBillPayload,
  settings: SystemSettingsDTO
): GuardrailEvaluation {
  const reasons: string[] = [];
  let allowed = true;
  const amount = Number(payload.amount) || 0;
  const domain = (payload.payeeDomain || "").toLowerCase().trim();
  const projectedMonthlySpent = settings.monthlySpent + amount;

  if (amount <= 0) {
    allowed = false;
    reasons.push("Payment amount must be greater than ₹0.");
  }

  const isBlockedDomain = settings.blockedDomains.some(
    (blocked) => domain && domain.includes(blocked.toLowerCase())
  );
  if (isBlockedDomain) {
    allowed = false;
    reasons.push(`Blocked domain policy triggered for "${domain}".`);
  }

  if (amount > settings.maxAutoApproveAmount) {
    reasons.push(
      `Exceeds per-transaction cap (₹${amount.toLocaleString("en-IN")} > ₹${settings.maxAutoApproveAmount.toLocaleString("en-IN")}).`
    );
  }

  if (projectedMonthlySpent > settings.monthlySpendingCap) {
    allowed = false;
    reasons.push(
      `Exceeds monthly budget cap (₹${projectedMonthlySpent.toLocaleString("en-IN")} > ₹${settings.monthlySpendingCap.toLocaleString("en-IN")}).`
    );
  }

  return {
    allowed,
    requiresTwoStep: settings.toolTiers.pay_bill === 2 || amount > settings.maxAutoApproveAmount,
    flag: reasons.length > 0 ? reasons.join(" ") : null,
    reasons,
    projectedMonthlySpent,
  };
}

export function isDomainBlocked(
  emailOrDomain: string,
  blockedDomains: string[]
): string | null {
  const lower = emailOrDomain.toLowerCase();
  const hit = blockedDomains.find((d) => lower.includes(d.toLowerCase()));
  return hit || null;
}
