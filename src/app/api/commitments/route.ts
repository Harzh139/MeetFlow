import { NextResponse } from "next/server";
import { CreateCommitmentSchema } from "@/lib/schema";
import { createCommitment, listCommitments } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const commitments = await listCommitments();
    return NextResponse.json({ commitments });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load commitments.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = CreateCommitmentSchema.safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "commitment"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid commitment payload: ${details}` },
        { status: 400 }
      );
    }

    const commitment = await createCommitment(parsed.data);
    return NextResponse.json({ commitment }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create commitment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
