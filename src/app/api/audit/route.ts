import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const eventType = searchParams.get("eventType");
    const download = searchParams.get("download") === "1";

    const rows = await prisma.auditLog.findMany({
      where: eventType && eventType !== "all" ? { eventType } : undefined,
      orderBy: { createdAt: "desc" },
      take: 250,
    });

    const logs = rows.map((row) => ({
      id: row.id,
      actor: row.actor,
      eventType: row.eventType,
      toolName: row.toolName,
      tier: row.tier,
      piiRedactedCount: row.piiRedactedCount,
      approvalStatus: row.approvalStatus,
      summary: row.summary,
      details: row.details ? JSON.parse(row.details) : null,
      createdAt: row.createdAt.toISOString(),
    }));

    if (download) {
      return new NextResponse(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            application: "Steward — Personal Chief of Staff",
            count: logs.length,
            logs,
          },
          null,
          2
        ),
        {
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": `attachment; filename="steward-audit-log-${new Date()
              .toISOString()
              .slice(0, 10)}.json"`,
          },
        }
      );
    }

    return NextResponse.json({ logs });
  } catch (error) {
    console.error("Audit GET error:", error);
    return NextResponse.json(
      { error: "Failed to load audit log." },
      { status: 500 }
    );
  }
}
