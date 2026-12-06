import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSystemSettings } from "@/lib/guardrails";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getSystemSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("Settings GET error:", error);
    return NextResponse.json(
      { error: "Failed to load settings." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const current = await getSystemSettings();

    const mode = body.mode === "google" ? "google" : body.mode === "sandbox" ? "sandbox" : current.mode;
    const maxAutoApproveAmount =
      typeof body.maxAutoApproveAmount === "number"
        ? Math.max(0, Math.round(body.maxAutoApproveAmount))
        : current.maxAutoApproveAmount;
    const monthlySpendingCap =
      typeof body.monthlySpendingCap === "number"
        ? Math.max(0, Math.round(body.monthlySpendingCap))
        : current.monthlySpendingCap;
    const blockedDomains = Array.isArray(body.blockedDomains)
      ? body.blockedDomains.map((d: unknown) => String(d).trim().toLowerCase()).filter(Boolean)
      : current.blockedDomains;
    const toolTiers =
      body.toolTiers && typeof body.toolTiers === "object"
        ? { ...current.toolTiers, ...body.toolTiers }
        : current.toolTiers;

    await prisma.systemSettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        mode,
        maxAutoApproveAmount,
        monthlySpendingCap,
        monthlySpent: current.monthlySpent,
        blockedDomains: JSON.stringify(blockedDomains),
        toolTiers: JSON.stringify(toolTiers),
      },
      update: {
        mode,
        maxAutoApproveAmount,
        monthlySpendingCap,
        blockedDomains: JSON.stringify(blockedDomains),
        toolTiers: JSON.stringify(toolTiers),
      },
    });

    await prisma.auditLog.create({
      data: {
        actor: "human",
        eventType: "SETTINGS_UPDATE",
        approvalStatus: "approved",
        summary: `Updated system guardrails (mode=${mode}, txCap=₹${maxAutoApproveAmount}, monthlyCap=₹${monthlySpendingCap}).`,
        details: JSON.stringify({
          mode,
          maxAutoApproveAmount,
          monthlySpendingCap,
          blockedDomainsCount: blockedDomains.length,
        }),
      },
    });

    const settings = await getSystemSettings();
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("Settings PUT error:", error);
    return NextResponse.json(
      { error: "Failed to save settings." },
      { status: 500 }
    );
  }
}
