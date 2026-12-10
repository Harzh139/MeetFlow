import { NextResponse } from "next/server";
import { listSyncHistory } from "@/lib/storage";
import { runWisprMeetingSync } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET() {
  try {
    const history = await listSyncHistory(25);
    return NextResponse.json({ history });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load sync history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST() {
  try {
    const summary = await runWisprMeetingSync({ useDemo: false });
    return NextResponse.json(summary, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Meeting synchronization failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
