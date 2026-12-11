import { NextResponse } from "next/server";
import { z } from "zod";
import { saveArcadeScore } from "@/lib/storage";

export const dynamic = "force-dynamic";

const ArcadeScoreRequestSchema = z.object({
  gameId: z.enum(["snake", "2048", "tictactoe", "minesweeper", "reaction"]),
  score: z.number().int().min(0).max(1_000_000).optional(),
  lowerIsBetter: z.boolean().optional(),
  statsDelta: z.record(z.string(), z.number().int()).optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ArcadeScoreRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid arcade score payload." },
        { status: 400 }
      );
    }

    const scores = await saveArcadeScore(parsed.data);
    return NextResponse.json({ scores }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save Arcade score.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
