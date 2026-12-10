import { NextResponse } from "next/server";
import { UpdateTaskRequestSchema } from "@/lib/schema";
import { deleteTaskById, updateTaskById } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateTaskRequestSchema.safeParse(body);

    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "patch"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid update payload: ${details}` },
        { status: 400 }
      );
    }

    const updated = await updateTaskById(id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    return NextResponse.json({ task: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update task.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = await deleteTaskById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete task.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
