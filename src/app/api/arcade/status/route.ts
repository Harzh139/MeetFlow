import { NextResponse } from "next/server";
import { getArcadeStatus } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getArcadeStatus();
    return NextResponse.json(state, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Arcade status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
