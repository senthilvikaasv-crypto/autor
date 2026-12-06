export type AppMode = "sandbox" | "google";

export type TrustTier = 0 | 1 | 2;

export type ToolName =
  | "read_inbox_emails"
  | "check_calendar_availability"
  | "create_calendar_event"
  | "draft_and_send_refund_email"
  | "autofill_form"
  | "pay_bill";

export type ActionStatus = "pending" | "executed" | "rejected" | "blocked";
export type ActionCategory = "bill" | "refund" | "appointment" | "form" | "general";

export interface VaultData {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  emergencyContact: string;
  governmentId: string;
  billingPreference: string;
  insurancePolicyId: string;
}

export interface MaskedVaultData {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  emergencyContact: string;
  governmentId: string;
  billingPreference: string;
  insurancePolicyId: string;
}

export interface PayBillPayload {
  payee: string;
  payeeDomain: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  dueDate: string;
  paymentMethod: string;
  notes?: string;
}

export interface RefundEmailPayload {
  to: string;
  subject: string;
  body: string;
  claimAmount: number;
  currency: string;
  referenceNumber: string;
  merchant: string;
}

export interface CalendarEventPayload {
  title: string;
  description: string;
  startTime: string; // ISO
  endTime: string; // ISO
  location: string;
  conflictCheckNote: string;
  alternativeSlotNote?: string;
}

export interface AutofillField {
  key: string;
  label: string;
  vaultField: keyof VaultData | "custom";
  value: string;
  maskedInAudit?: boolean;
}

export interface AutofillFormPayload {
  formTitle: string;
  recipientOrg: string;
  recipientEmail: string;
  formType: string;
  fields: AutofillField[];
}

export type ActionPayload =
  | PayBillPayload
  | RefundEmailPayload
  | CalendarEventPayload
  | AutofillFormPayload;

export interface ActionItemDTO {
  id: string;
  toolName: ToolName | string;
  tier: TrustTier;
  status: ActionStatus;
  title: string;
  summary: string;
  reasoning: string;
  category: ActionCategory;
  payload: Record<string, unknown>;
  sanitizedContext: string;
  piiMaskedCount: number;
  piiTypes: string[];
  guardrailFlag: string | null;
  financialImpact: number;
  impactType: "none" | "spend" | "recovery";
  executionResult: Record<string, unknown> | null;
  sourceEmailId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SystemSettingsDTO {
  id: string;
  mode: AppMode;
  maxAutoApproveAmount: number;
  monthlySpendingCap: number;
  monthlySpent: number;
  blockedDomains: string[];
  toolTiers: Record<ToolName, TrustTier>;
  googleConnected: boolean;
  googleEmail: string | null;
  googleConfigured: boolean;
  geminiConfigured: boolean;
  stripeConfigured: boolean;
  updatedAt: string;
}

export interface BriefingDTO {
  id: string;
  summary: string;
  highlights: string[];
  piiMaskedTotal: number;
  emailsScanned: number;
  engine: string;
  createdAt: string;
}

export interface AuditLogDTO {
  id: string;
  actor: "agent" | "human" | "guardrail" | "system";
  eventType: string;
  toolName: string | null;
  tier: number | null;
  piiRedactedCount: number;
  approvalStatus: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface ChatMessageDTO {
  id: string;
  role: "user" | "assistant";
  content: string;
  piiMaskedCount: number;
  actionsCreated: string[];
  toolCalls: Array<{ tool: string; tier: number; summary: string }>;
  createdAt: string;
}

export interface DashboardKPIs {
  tasksHandled: number;
  moneyProtectedOrRecovered: number;
  piiMaskedTotal: number;
  pendingApprovals: number;
}
