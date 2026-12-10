import { NextResponse } from "next/server";
import { deleteMeetingById, getMeetingById, listTasks } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const meeting = await getMeetingById(id);
    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }
    const allTasks = await listTasks();
    const linkedTasks = allTasks.filter((t) => t.sourceMeetingId === id);
    return NextResponse.json({ meeting, tasks: linkedTasks });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load meeting.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = await deleteMeetingById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete meeting.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
