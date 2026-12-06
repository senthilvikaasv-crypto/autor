import { NextResponse } from "next/server";
import { seedDemoSandbox } from "@/lib/seed-data";

export async function POST(req: Request) {
  try {
    let resetVault = false;
    try {
      const body = await req.json();
      resetVault = Boolean(body?.resetVault);
    } catch {
      // empty body ok
    }

    const result = await seedDemoSandbox({ resetVault });
    return NextResponse.json({
      ok: true,
      message: "Demo Sandbox reset and seeded cleanly.",
      ...result,
    });
  } catch (error) {
    console.error("Seed POST error:", error);
    return NextResponse.json(
      { error: "Failed to seed Demo Sandbox." },
      { status: 500 }
    );
  }
}
