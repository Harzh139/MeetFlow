import { NextResponse } from "next/server";
import { computeWeeklyInsights, generateWeeklyAiReview } from "@/lib/insights";
import {
  getUserSettings,
  listCommitments,
  listMeetings,
  listTasks,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [tasks, meetings, commitments, settings] = await Promise.all([
      listTasks(),
      listMeetings(),
      listCommitments(),
      getUserSettings(),
    ]);

    const metrics = computeWeeklyInsights({
      tasks,
      meetings,
      commitments,
      timezone: settings.timezone,
    });

    return NextResponse.json({ metrics });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to compute weekly insights.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const [tasks, meetings, commitments, settings] = await Promise.all([
      listTasks(),
      listMeetings(),
      listCommitments(),
      getUserSettings(),
    ]);

    let forceMock = false;
    try {
      const body = await request.json();
      forceMock = Boolean(body?.forceMock);
    } catch {
      // Optional body
    }

    const metrics = computeWeeklyInsights({
      tasks,
      meetings,
      commitments,
      timezone: settings.timezone,
    });

    const review = await generateWeeklyAiReview({
      metrics,
      primaryModel: settings.primaryModel,
      fallbackModel: settings.fallbackModel || null,
      forceMock,
    });

    return NextResponse.json({ metrics, review });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate weekly review.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
