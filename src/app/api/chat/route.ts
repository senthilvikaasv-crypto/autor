import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runChatCommand } from "@/lib/agent";

export async function GET() {
  try {
    const rows = await prisma.chatMessage.findMany({
      orderBy: { createdAt: "asc" },
      take: 50,
    });
    return NextResponse.json({
      messages: rows.map((c) => ({
        id: c.id,
        role: c.role,
        content: c.content,
        piiMaskedCount: c.piiMaskedCount,
        actionsCreated: c.actionsCreated ? JSON.parse(c.actionsCreated) : [],
        toolCalls: c.toolCalls ? JSON.parse(c.toolCalls) : [],
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Chat GET error:", error);
    return NextResponse.json(
      { error: "Failed to load chat history." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    if (!message) {
      return NextResponse.json(
        { error: "Message is required." },
        { status: 400 }
      );
    }

    const result = await runChatCommand(message);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Chat POST error:", error);
    const msg =
      error instanceof Error ? error.message : "Failed to process chat command.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
