import { NextResponse } from "next/server";
import { executeApprovedAction } from "@/lib/agent";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const action = await executeApprovedAction({
      actionId: id,
      updatedPayload: body?.updatedPayload,
      twoStepConfirmation: body?.twoStepConfirmation,
    });

    return NextResponse.json({ ok: true, action });
  } catch (error) {
    console.error("Approve POST error:", error);
    const msg =
      error instanceof Error ? error.message : "Failed to approve action.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
