import { NextResponse } from "next/server";
import { SaveMeetingRequestSchema } from "@/lib/schema";
import { listMeetings, saveMeetingWithTasks } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const meetings = await listMeetings();
    return NextResponse.json({ meetings });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load meeting history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = SaveMeetingRequestSchema.safeParse(body);

    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid meeting payload: ${details}` },
        { status: 400 }
      );
    }

    const { tasks, ...meetingData } = parsed.data;
    const result = await saveMeetingWithTasks({
      meeting: meetingData,
      tasks,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save meeting and tasks.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
