import { NextResponse } from "next/server";
import { rejectAction } from "@/lib/agent";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const action = await rejectAction(id, body?.reason);
    return NextResponse.json({ ok: true, action });
  } catch (error) {
    console.error("Reject POST error:", error);
    const msg =
      error instanceof Error ? error.message : "Failed to reject action.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
