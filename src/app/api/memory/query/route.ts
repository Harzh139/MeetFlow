import { NextResponse } from "next/server";
import { MemoryQueryRequestSchema } from "@/lib/schema";
import { queryMeetingMemory } from "@/lib/memory";
import {
  getUserSettings,
  listCommitments,
  listMeetings,
  listTasks,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = MemoryQueryRequestSchema.safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "query"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid query: ${details}` },
        { status: 400 }
      );
    }

    const [meetings, tasks, commitments, settings] = await Promise.all([
      listMeetings(),
      listTasks(),
      listCommitments(),
      getUserSettings(),
    ]);

    const result = await queryMeetingMemory({
      query: parsed.data.query,
      limit: parsed.data.limit,
      meetings,
      tasks,
      commitments,
      primaryModel: settings.primaryModel,
      fallbackModel: settings.fallbackModel || null,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to query meeting memory.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
