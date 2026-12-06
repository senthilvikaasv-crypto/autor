import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSystemSettings } from "@/lib/guardrails";
import { seedDemoSandbox } from "@/lib/seed-data";
import { redactPII } from "@/lib/privacy";
import { fetchGoogleCalendarEvents, fetchGoogleUnreadEmails } from "@/lib/google";
import type {
  ActionItemDTO,
  BriefingDTO,
  ChatMessageDTO,
  DashboardKPIs,
  TrustTier,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    let settings = await getSystemSettings();

    // Auto-seed sandbox on fresh empty database for instant zero-friction boot
    const [emailCount, actionCount] = await Promise.all([
      prisma.sandboxEmail.count(),
      prisma.actionItem.count(),
    ]);
    if (settings.mode === "sandbox" && emailCount === 0 && actionCount === 0) {
      await seedDemoSandbox();
      settings = await getSystemSettings();
    }

    const [actionRows, latestBriefing, auditPiiAgg, chatRows] =
      await Promise.all([
        prisma.actionItem.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.briefing.findFirst({ orderBy: { createdAt: "desc" } }),
        prisma.auditLog.aggregate({
          where: { eventType: "PII_REDACTION" },
          _sum: { piiRedactedCount: true },
        }),
        prisma.chatMessage.findMany({
          orderBy: { createdAt: "asc" },
          take: 40,
        }),
      ]);

    const actions: ActionItemDTO[] = actionRows.map((row) => ({
      id: row.id,
      toolName: row.toolName,
      tier: row.tier as TrustTier,
      status: row.status as ActionItemDTO["status"],
      title: row.title,
      summary: row.summary,
      reasoning: row.reasoning,
      category: row.category as ActionItemDTO["category"],
      payload: JSON.parse(row.payload),
      sanitizedContext: row.sanitizedContext,
      piiMaskedCount: row.piiMaskedCount,
      piiTypes: JSON.parse(row.piiTypes || "[]"),
      guardrailFlag: row.guardrailFlag,
      financialImpact: row.financialImpact,
      impactType: row.impactType as ActionItemDTO["impactType"],
      executionResult: row.executionResult
        ? JSON.parse(row.executionResult)
        : null,
      sourceEmailId: row.sourceEmailId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    const executed = actions.filter((a) => a.status === "executed");
    const pending = actions.filter((a) => a.status === "pending");
    const blocked = actions.filter((a) => a.status === "blocked");

    const moneyRecovered = executed
      .filter((a) => a.impactType === "recovery")
      .reduce((acc, a) => acc + a.financialImpact, 0);
    const moneyProtectedBlocked = blocked.reduce(
      (acc, a) => acc + a.financialImpact,
      0
    );
    const billsPaid = executed
      .filter((a) => a.impactType === "spend")
      .reduce((acc, a) => acc + a.financialImpact, 0);

    const piiFromActions = actions.reduce(
      (acc, a) => acc + a.piiMaskedCount,
      0
    );
    const piiMaskedTotal = Math.max(
      auditPiiAgg._sum.piiRedactedCount || 0,
      latestBriefing?.piiMaskedTotal || 0,
      piiFromActions
    );

    const kpis: DashboardKPIs = {
      tasksHandled: executed.length,
      moneyProtectedOrRecovered:
        moneyRecovered + moneyProtectedBlocked + billsPaid,
      piiMaskedTotal,
      pendingApprovals: pending.length,
    };

    const briefing: BriefingDTO | null = latestBriefing
      ? {
          id: latestBriefing.id,
          summary: latestBriefing.summary,
          highlights: JSON.parse(latestBriefing.highlights || "[]"),
          piiMaskedTotal: latestBriefing.piiMaskedTotal,
          emailsScanned: latestBriefing.emailsScanned,
          engine: latestBriefing.engine,
          createdAt: latestBriefing.createdAt.toISOString(),
        }
      : null;

    const chatMessages: ChatMessageDTO[] = chatRows.map((c) => ({
      id: c.id,
      role: c.role as "user" | "assistant",
      content: c.content,
      piiMaskedCount: c.piiMaskedCount,
      actionsCreated: c.actionsCreated ? JSON.parse(c.actionsCreated) : [],
      toolCalls: c.toolCalls ? JSON.parse(c.toolCalls) : [],
      createdAt: c.createdAt.toISOString(),
    }));

    // Load sanitized inbox preview & calendar events
    let emails: Array<{
      id: string;
      fromName: string;
      fromEmail: string;
      subject: string;
      snippet: string;
      category: string;
      isUnread: boolean;
      receivedAt: string;
      piiMaskedCount: number;
    }> = [];
    let calendarEvents: Array<{
      id: string;
      title: string;
      startTime: string;
      endTime: string;
      location: string | null;
      source: string;
    }> = [];

    if (settings.mode === "google" && settings.googleConnected) {
      try {
        const [gEmails, gCal] = await Promise.all([
          fetchGoogleUnreadEmails(8),
          fetchGoogleCalendarEvents(4),
        ]);
        emails = gEmails.map((e) => {
          const scan = redactPII(`${e.subject}\n${e.body}`);
          return {
            id: e.id,
            fromName: e.fromName,
            fromEmail: e.fromEmail,
            subject: redactPII(e.subject).sanitizedText,
            snippet: redactPII(e.snippet).sanitizedText,
            category: e.category,
            isUnread: e.isUnread,
            receivedAt: e.receivedAt,
            piiMaskedCount: scan.count,
          };
        });
        calendarEvents = gCal.map((c) => ({
          id: c.id,
          title: c.title,
          startTime: c.startTime,
          endTime: c.endTime,
          location: c.location,
          source: c.source,
        }));
      } catch (err) {
        console.warn("Google live fetch warning:", err);
      }
    } else {
      const [sEmails, sCal] = await Promise.all([
        prisma.sandboxEmail.findMany({ orderBy: { receivedAt: "desc" } }),
        prisma.sandboxCalendarEvent.findMany({
          orderBy: { startTime: "asc" },
        }),
      ]);
      emails = sEmails.map((e) => {
        const scan = redactPII(`${e.subject}\n${e.body}`);
        return {
          id: e.id,
          fromName: e.fromName,
          fromEmail: e.fromEmail,
          subject: redactPII(e.subject).sanitizedText,
          snippet: redactPII(e.snippet).sanitizedText,
          category: e.category,
          isUnread: e.isUnread,
          receivedAt: e.receivedAt.toISOString(),
          piiMaskedCount: scan.count,
        };
      });
      calendarEvents = sCal.map((c) => ({
        id: c.id,
        title: c.title,
        startTime: c.startTime.toISOString(),
        endTime: c.endTime.toISOString(),
        location: c.location,
        source: c.source,
      }));
    }

    return NextResponse.json({
      settings,
      briefing,
      actions,
      kpis,
      emails,
      calendarEvents,
      chatMessages,
    });
  } catch (error) {
    console.error("Dashboard GET error:", error);
    return NextResponse.json(
      { error: "Failed to load dashboard snapshot." },
      { status: 500 }
    );
  }
}
