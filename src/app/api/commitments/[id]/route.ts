import { NextResponse } from "next/server";
import { UpdateCommitmentSchema } from "@/lib/schema";
import { deleteCommitmentById, updateCommitmentById } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateCommitmentSchema.safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "commitment"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid commitment update: ${details}` },
        { status: 400 }
      );
    }

    const updated = await updateCommitmentById(id, parsed.data);
    if (!updated) {
      return NextResponse.json(
        { error: "Commitment not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ commitment: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update commitment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = await deleteCommitmentById(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Commitment not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete commitment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
