import { NextResponse } from "next/server";
import { clearWisprTokens, getWisprTokens } from "@/lib/storage";
import { revokeWisprTokens, toPublicWisprStatus } from "@/lib/wispr-mcp";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const existing = await getWisprTokens();
    if (existing) {
      await revokeWisprTokens(existing);
    }
    await clearWisprTokens();
    return NextResponse.json({
      disconnected: true,
      status: toPublicWisprStatus(null),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to disconnect Wispr Flow.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
