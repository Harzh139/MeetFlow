import { NextResponse } from "next/server";
import { z } from "zod";
import { runPersistedDailyRollover } from "@/lib/storage";
import { getTodayDateString } from "@/lib/rollover";

export const dynamic = "force-dynamic";

const RolloverRequestSchema = z
  .object({
    targetDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "targetDate must be YYYY-MM-DD")
      .optional(),
  })
  .optional();

export async function POST(request: Request) {
  try {
    let targetDate = getTodayDateString();
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const rawBody = await request.text();
      if (rawBody.trim().length > 0) {
        const body = JSON.parse(rawBody);
        const parsed = RolloverRequestSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "targetDate must be YYYY-MM-DD" },
            { status: 400 }
          );
        }
        if (parsed.data?.targetDate) {
          targetDate = parsed.data.targetDate;
        }
      }
    }

    const result = await runPersistedDailyRollover(targetDate);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to execute daily rollover.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
