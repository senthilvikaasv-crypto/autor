import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST() {
  try {
    await prisma.systemSettings.update({
      where: { id: "default" },
      data: {
        mode: "sandbox",
        googleAccessToken: null,
        googleRefreshToken: null,
        googleTokenExpiry: null,
        googleEmail: null,
      },
    });

    await prisma.auditLog.create({
      data: {
        actor: "human",
        eventType: "SETTINGS_UPDATE",
        approvalStatus: "approved",
        summary: "Disconnected Google OAuth tokens and reverted to Demo Sandbox.",
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Google disconnect error:", error);
    return NextResponse.json(
      { error: "Failed to disconnect Google account." },
      { status: 500 }
    );
  }
}
