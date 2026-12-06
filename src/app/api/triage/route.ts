import { NextResponse } from "next/server";
import { runMorningTriage } from "@/lib/agent";

export async function POST() {
  try {
    const result = await runMorningTriage();
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (error) {
    console.error("Triage POST error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to run Morning Triage.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
