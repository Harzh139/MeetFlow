import { NextResponse } from "next/server";
import { z } from "zod";
import { mutateArcadeSession } from "@/lib/storage";

export const dynamic = "force-dynamic";

const ArcadeSessionRequestSchema = z.object({
  action: z.enum(["start", "heartbeat", "pause", "end"]),
  gameId: z.enum(["snake", "2048", "tictactoe", "minesweeper", "reaction"]),
  tabId: z.string().trim().min(1).max(120),
  sessionId: z.string().trim().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    let rawBody: unknown;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      rawBody = await request.json();
    } else {
      // Support navigator.sendBeacon text/plain payloads on page unload
      const text = await request.text();
      rawBody = JSON.parse(text);
    }

    const parsed = ArcadeSessionRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid arcade session payload." },
        { status: 400 }
      );
    }

    const result = await mutateArcadeSession(parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update Arcade session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
