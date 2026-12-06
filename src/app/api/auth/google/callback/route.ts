import { NextResponse } from "next/server";
import { google } from "googleapis";
import { createOAuthClient, saveGoogleTokens } from "@/lib/google";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code");
    const err = searchParams.get("error");

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    if (err || !code) {
      return NextResponse.redirect(
        `${baseUrl}/?google_error=${encodeURIComponent(err || "missing_code")}`
      );
    }

    const client = createOAuthClient();
    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);

    let email: string | null = null;
    try {
      const oauth2 = google.oauth2({ version: "v2", auth: client });
      const info = await oauth2.userinfo.get();
      email = info.data.email || null;
    } catch {
      email = null;
    }

    await saveGoogleTokens({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expiry_date: tokens.expiry_date,
      email,
    });

    await prisma.auditLog.create({
      data: {
        actor: "human",
        eventType: "SETTINGS_UPDATE",
        approvalStatus: "approved",
        summary: `Connected Live Google Account (${email || "OAuth 2.0"}) for Gmail & Calendar.`,
      },
    });

    return NextResponse.redirect(`${baseUrl}/?google=connected`);
  } catch (error) {
    console.error("Google OAuth callback error:", error);
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    return NextResponse.redirect(`${baseUrl}/?google_error=oauth_failed`);
  }
}
