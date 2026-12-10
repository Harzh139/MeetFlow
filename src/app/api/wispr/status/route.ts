import { NextResponse } from "next/server";
import { getWisprTokens } from "@/lib/storage";
import { toPublicWisprStatus } from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tokens = await getWisprTokens();
    return NextResponse.json({ status: toPublicWisprStatus(tokens) });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Wispr Flow status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
