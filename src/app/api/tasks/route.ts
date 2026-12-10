import { NextResponse } from "next/server";
import { SaveMeetingTaskInputSchema } from "@/lib/schema";
import {
  createSingleTask,
  getUserSettings,
  listTasks,
  runPersistedDailyRollover,
} from "@/lib/storage";
import {
  getCurrentTimeHHMM,
  getTodayDateString,
  isEligibleForRollover,
} from "@/lib/rollover";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const autoRollover = url.searchParams.get("autoRollover") === "true";
    const settings = await getUserSettings();
    const today = getTodayDateString(new Date(), settings.timezone);
    const currentHHMM = getCurrentTimeHHMM(new Date(), settings.timezone);

    const shouldAutoRoll =
      autoRollover &&
      settings.autoRolloverEnabled &&
      currentHHMM >= settings.dailyRolloverTime;

    if (shouldAutoRoll) {
      const rolled = await runPersistedDailyRollover(today, {
        ensureWorkingDayTarget: true,
      });
      return NextResponse.json({
        tasks: rolled.tasks,
        today,
        timezone: settings.timezone,
        rolledCount: rolled.rolledCount,
        rolledTaskIds: rolled.rolledTaskIds,
        rolloverEligibleCount: 0,
      });
    }

    const tasks = await listTasks();
    const rolloverEligibleCount = tasks.filter((t) =>
      isEligibleForRollover(t, today)
    ).length;

    return NextResponse.json({
      tasks,
      today,
      timezone: settings.timezone,
      rolledCount: 0,
      rolledTaskIds: [],
      rolloverEligibleCount,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load tasks.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = SaveMeetingTaskInputSchema.safeParse(body);

    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "task"}: ${i.message}`)
        .join("; ");
      return NextResponse.json(
        { error: `Invalid task payload: ${details}` },
        { status: 400 }
      );
    }

    const result = await createSingleTask({
      ...parsed.data,
      sourceMeetingId:
        typeof body.sourceMeetingId === "string" ? body.sourceMeetingId : null,
    });

    if (result.duplicate) {
      return NextResponse.json(
        {
          error: `Duplicate task prevented: matches "${result.duplicate.existingTaskTitle}" (${result.duplicate.reason}).`,
          duplicate: result.duplicate,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ task: result.task }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create task.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
