import { prisma } from "./prisma";
import {
  DEFAULT_BLOCKED_DOMAINS,
  DEFAULT_TOOL_TIERS,
} from "./guardrails";
import { DEFAULT_VAULT_DATA, ensureVaultRecord, updateVaultRecord } from "./vault";

function getRelativeDay(daysOffset: number, hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export async function seedDemoSandbox(options?: { resetVault?: boolean }) {
  // Clear transient sandbox tables while preserving system settings structure
  await prisma.actionItem.deleteMany({});
  await prisma.sandboxEmail.deleteMany({});
  await prisma.sandboxCalendarEvent.deleteMany({});
  await prisma.briefing.deleteMany({});
  await prisma.chatMessage.deleteMany({});
  await prisma.auditLog.deleteMany({});

  // Reset system settings to clean sandbox defaults (keep OAuth tokens if any, switch mode to sandbox)
  await prisma.systemSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      mode: "sandbox",
      maxAutoApproveAmount: 5000,
      monthlySpendingCap: 25000,
      monthlySpent: 4200,
      blockedDomains: JSON.stringify(DEFAULT_BLOCKED_DOMAINS),
      toolTiers: JSON.stringify(DEFAULT_TOOL_TIERS),
    },
    update: {
      mode: "sandbox",
      maxAutoApproveAmount: 5000,
      monthlySpendingCap: 25000,
      monthlySpent: 4200,
      blockedDomains: JSON.stringify(DEFAULT_BLOCKED_DOMAINS),
      toolTiers: JSON.stringify(DEFAULT_TOOL_TIERS),
    },
  });

  if (options?.resetVault) {
    await updateVaultRecord(DEFAULT_VAULT_DATA, "system");
  } else {
    await ensureVaultRecord();
  }

  const dueDate = getRelativeDay(2, 18, 0);
  const dueDateLabel = dueDate.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const tomorrowDateLabel = getRelativeDay(1, 9, 0).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  // Seed Calendar Events (so tomorrow 11:00 AM conflicts with Product Sync!)
  await prisma.sandboxCalendarEvent.createMany({
    data: [
      {
        title: "Q4 Product Architecture Sync",
        description: "Weekly engineering & design review",
        startTime: getRelativeDay(1, 10, 30),
        endTime: getRelativeDay(1, 11, 30),
        location: "Google Meet",
        source: "sandbox",
      },
      {
        title: "Lunch with Vikram",
        description: "Catch-up at Indiranagar 100ft Road",
        startTime: getRelativeDay(1, 13, 0),
        endTime: getRelativeDay(1, 14, 0),
        location: "Toit Brewpub, Indiranagar",
        source: "sandbox",
      },
      {
        title: "Investor Metrics Prep",
        description: "Review KPI deck before Friday call",
        startTime: getRelativeDay(1, 17, 0),
        endTime: getRelativeDay(1, 18, 0),
        location: "Home Office",
        source: "sandbox",
      },
    ],
  });

  // Seed 4 core scenario emails + 1 blocked-domain suspicious email
  await prisma.sandboxEmail.createMany({
    data: [
      {
        externalId: "sandbox-bill-001",
        fromName: "BESCOM Power Billing",
        fromEmail: "billing@bescom-utility.in",
        subject: `Electricity Bill Overdue in 2 Days — ₹3,450 (Invoice #INV-EL-2026-8841)`,
        snippet: `Your monthly electricity bill of ₹3,450 is due on ${dueDateLabel}. Please settle before late penalty applies.`,
        body: `Dear Aarav Mehta,\n\nYour BESCOM residential electricity statement (Account No: 918273645012, Consumer ID: KA-BLR-44910) for Flat 402, Greenview Residency is due in 2 days (${dueDateLabel}).\n\nInvoice Number: INV-EL-2026-8841\nBilling Cycle: Nov 2026 (412 kWh)\nAmount Due: ₹3,450.00\nRegistered Autopay Card on File: 4532 8910 2234 9012\nContact Mobile: +91 98201 44589\n\nNote: Autopay failed due to an expired CVV prompt. Please pay ₹3,450 before ${dueDateLabel} to avoid a ₹250 disconnection/late fee.`,
        category: "bill",
        isUnread: true,
        receivedAt: getRelativeDay(0, 8, 15),
        metadata: JSON.stringify({
          payee: "BESCOM Power Utility",
          payeeDomain: "bescom-utility.in",
          invoiceNumber: "INV-EL-2026-8841",
          amount: 3450,
          currency: "INR",
          dueDate: dueDate.toISOString(),
        }),
      },
      {
        externalId: "sandbox-refund-002",
        fromName: "IndiGo Customer Relations",
        fromEmail: "support@goindigo-care.in",
        subject: "Re: Flight 6E-214 Cancelled (PNR: XK9M4P) — Refund Pending",
        snippet:
          "We acknowledge cancellation of flight 6E-214. Your refund of ₹6,800 has been queued but requires written confirmation.",
        body: `Dear Passenger,\n\nThank you for reaching out regarding your cancelled flight 6E-214 (BLR -> BOM, PNR: XK9M4P) booked with Card 4532-8910-2234-9012.\n\nEligible Refund Amount: ₹6,800.00\nPassenger PAN on file: ABCPM4821K\nPhone: +91 98201 44589\n\nOur automated queue shows no response from your side in the last 7 days. Please reply with your PNR (XK9M4P) and explicit claim confirmation so our finance desk can release ₹6,800 to your original payment method within 48 hours.`,
        category: "refund",
        isUnread: true,
        receivedAt: getRelativeDay(0, 7, 45),
        threadHistory: JSON.stringify([
          {
            from: "Aarav Mehta",
            date: getRelativeDay(-7, 14, 20).toISOString(),
            message:
              "Flight 6E-214 was cancelled by airline due to operational reasons. Requesting full refund of ₹6,800.",
          },
          {
            from: "IndiGo Customer Relations",
            date: getRelativeDay(-5, 11, 5).toISOString(),
            message:
              "We confirm involuntary cancellation for PNR XK9M4P. Refund of ₹6,800 is eligible.",
          },
        ]),
        metadata: JSON.stringify({
          merchant: "IndiGo Airlines",
          referenceNumber: "XK9M4P",
          flightNumber: "6E-214",
          claimAmount: 6800,
          currency: "INR",
        }),
      },
      {
        externalId: "sandbox-appt-003",
        fromName: "SmileCare Dental Clinic",
        fromEmail: "appointments@smilecaredental.in",
        subject: `Reschedule Request: Dental Checkup & Cleaning (${tomorrowDateLabel})`,
        snippet:
          "Dr. Nair has two openings tomorrow: 11:00 AM–11:45 AM or 3:30 PM–4:15 PM. Let us know which works.",
        body: `Hi Aarav,\n\nDr. Meera Nair had an urgent surgery shift tomorrow (${tomorrowDateLabel}). We need to move your routine dental checkup & scaling.\n\nAvailable slots tomorrow (${tomorrowDateLabel}):\n- Option A: 11:00 AM – 11:45 AM\n- Option B: 3:30 PM – 4:15 PM\n\nClinic Address: SmileCare Dental Studio, 12th Main, Indiranagar\nPatient Phone on record: +91 98201 44589\n\nPlease confirm which slot fits your calendar so we can lock it in.`,
        category: "appointment",
        isUnread: true,
        receivedAt: getRelativeDay(0, 8, 50),
        metadata: JSON.stringify({
          clinic: "SmileCare Dental Studio",
          location: "SmileCare Dental Studio, 12th Main, Indiranagar",
          optionA: {
            start: getRelativeDay(1, 11, 0).toISOString(),
            end: getRelativeDay(1, 11, 45).toISOString(),
          },
          optionB: {
            start: getRelativeDay(1, 15, 30).toISOString(),
            end: getRelativeDay(1, 16, 15).toISOString(),
          },
        }),
      },
      {
        externalId: "sandbox-form-004",
        fromName: "Greenview Residency & StarHealth Desk",
        fromEmail: "records@greenview-residency.in",
        subject:
          "Action Needed: Annual Lease Renewal & Health Insurance Rider Form",
        snippet:
          "Please submit your verified tenant & insurance rider details (Full Name, Address, PAN, Emergency Contact) by Friday.",
        body: `Hello Aarav,\n\nYour annual apartment lease renewal & society group medical rider verification is due this week.\n\nRequired JSON/Form Fields:\n1. Full Legal Name\n2. Current Residential Address\n3. Contact Phone\n4. Government ID (PAN)\n5. Emergency Contact\n6. Health Insurance Policy ID\n7. Preferred Billing / Autopay Mandate\n\nPlease verify and submit the pre-filled renewal declaration.`,
        category: "form",
        isUnread: true,
        receivedAt: getRelativeDay(0, 6, 30),
        metadata: JSON.stringify({
          formTitle: "Greenview Lease Renewal & Health Rider Declaration",
          recipientOrg: "Greenview Residency Management",
          recipientEmail: "records@greenview-residency.in",
          formType: "lease_and_insurance_claim",
        }),
      },
      {
        externalId: "sandbox-blocked-005",
        fromName: "Account Security Verify",
        fromEmail: "notice@urgent-wire-verify.net",
        subject: "URGENT: Immediate ₹18,500 Verification Transfer Required",
        snippet:
          "Click to authorize an urgent wire verification transfer of ₹18,500 within 2 hours.",
        body: `URGENT NOTICE: Your account requires an immediate ₹18,500 verification deposit to urgent-wire-verify.net. Pay now to prevent suspension.`,
        category: "general",
        isUnread: true,
        receivedAt: getRelativeDay(0, 5, 10),
        metadata: JSON.stringify({
          suspicious: true,
          domain: "urgent-wire-verify.net",
        }),
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      actor: "system",
      eventType: "SEED_RESET",
      approvalStatus: "auto",
      summary:
        "Demo Sandbox initialized with 4 actionable scenarios (Bill, Refund, Dental Conflict, Lease Form), 3 calendar events, and 1 blocked-domain threat.",
      details: JSON.stringify({
        emailsSeeded: 5,
        calendarEventsSeeded: 3,
      }),
    },
  });

  return {
    emailsSeeded: 5,
    calendarEventsSeeded: 3,
  };
}
