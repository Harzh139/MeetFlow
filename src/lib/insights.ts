import {
  generateGeminiTextWithFallback,
  getConfiguredGeminiModel,
  isGeminiConfigured,
  isMockModeForced,
} from "@/lib/gemini";
import {
  addCalendarDays,
  DEFAULT_TIMEZONE,
  getTodayDateString,
  isTaskOverdue,
} from "@/lib/rollover";
import {
  GEMINI_WEEKLY_REVIEW_SCHEMA,
  WeeklyReviewOutputSchema,
} from "@/lib/schema";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskPriority,
  TaskRecord,
  WeeklyAiReview,
  WeeklyInsightsMetrics,
} from "@/types/meetflow";

export function computeWeeklyInsights(params: {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today?: string;
  timezone?: string;
}): WeeklyInsightsMetrics {
  const timezone = params.timezone || DEFAULT_TIMEZONE;
  const today = params.today || getTodayDateString(new Date(), timezone);
  const weekStart = addCalendarDays(today, -6);
  const weekEnd = today;
  const threeDaysOut = addCalendarDays(today, 3);

  let tasksCompletedThisWeek = 0;
  let tasksCompletedTotal = 0;
  let tasksCreatedFromMeetingsThisWeek = 0;
  let tasksCreatedFromMeetingsTotal = 0;
  let tasksCarriedForwardActive = 0;
  let totalCarryForwardEvents = 0;
  let overdueTasksCount = 0;
  let pendingTasksCount = 0;
  let awaitingConfirmationCount = 0;

  const workloadByPriority: Record<TaskPriority, number> = {
    urgent: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  const dailyMap = new Map<string, { completed: number; created: number }>();
  for (let i = 0; i < 7; i++) {
    const d = addCalendarDays(weekStart, i);
    dailyMap.set(d, { completed: 0, created: 0 });
  }

  const repeatedlyDelayedTasks: WeeklyInsightsMetrics["repeatedlyDelayedTasks"] = [];

  for (const task of params.tasks) {
    const createdDate = task.createdAt.slice(0, 10);
    const completedDate = task.completedAt ? task.completedAt.slice(0, 10) : null;
    const fromMeeting = Boolean(task.sourceMeetingId);

    totalCarryForwardEvents += task.carryForwardCount;

    if (fromMeeting) {
      tasksCreatedFromMeetingsTotal++;
      if (createdDate >= weekStart && createdDate <= weekEnd) {
        tasksCreatedFromMeetingsThisWeek++;
      }
    }

    if (dailyMap.has(createdDate)) {
      dailyMap.get(createdDate)!.created++;
    }

    if (task.status === "completed") {
      tasksCompletedTotal++;
      if (completedDate && completedDate >= weekStart && completedDate <= weekEnd) {
        tasksCompletedThisWeek++;
      }
      if (completedDate && dailyMap.has(completedDate)) {
        dailyMap.get(completedDate)!.completed++;
      }
    } else {
      pendingTasksCount++;
      workloadByPriority[task.priority]++;
      if (!task.confirmed) {
        awaitingConfirmationCount++;
      }
      if (isTaskOverdue(task, today)) {
        overdueTasksCount++;
      }
      if (task.carryForwardCount > 0) {
        tasksCarriedForwardActive++;
      }
      if (task.carryForwardCount >= 2) {
        repeatedlyDelayedTasks.push({
          id: task.id,
          title: task.title,
          carryForwardCount: task.carryForwardCount,
          scheduledDate: task.scheduledDate,
          explicitDeadline: task.explicitDeadline,
          sourceMeeting: task.sourceMeeting,
        });
      }
    }
  }

  repeatedlyDelayedTasks.sort((a, b) => b.carryForwardCount - a.carryForwardCount);

  const totalTasks = params.tasks.length;
  const completionRatePercent =
    totalTasks > 0 ? Math.round((tasksCompletedTotal / totalTasks) * 100) : 0;

  const meetingsThisWeek = params.meetings.filter(
    (m) => m.meetingDate >= weekStart && m.meetingDate <= weekEnd
  ).length;

  const avgTasksPerMeeting =
    params.meetings.length > 0
      ? Math.round((tasksCreatedFromMeetingsTotal / params.meetings.length) * 10) / 10
      : 0;

  const openCommitments = params.commitments.filter(
    (c) => c.status === "open" || c.status === "at_risk"
  );
  const outstandingCommitmentsCount = openCommitments.length;
  const approachingCommitmentsCount = openCommitments.filter(
    (c) => c.expectedDeadline !== null && c.expectedDeadline <= threeDaysOut
  ).length;

  const dailyCompletions = Array.from(dailyMap.entries()).map(([date, counts]) => ({
    date,
    completed: counts.completed,
    created: counts.created,
  }));

  return {
    weekStart,
    weekEnd,
    today,
    timezone,
    tasksCompletedThisWeek,
    tasksCompletedTotal,
    tasksCreatedFromMeetingsThisWeek,
    tasksCreatedFromMeetingsTotal,
    tasksCarriedForwardActive,
    totalCarryForwardEvents,
    overdueTasksCount,
    pendingTasksCount,
    awaitingConfirmationCount,
    completionRatePercent,
    repeatedlyDelayedTasks,
    outstandingCommitmentsCount,
    approachingCommitmentsCount,
    meetingsThisWeek,
    avgTasksPerMeeting,
    workloadByPriority,
    dailyCompletions,
  };
}

function buildGroundedMockWeeklyReview(
  metrics: WeeklyInsightsMetrics,
  configuredModel: string
): WeeklyAiReview {
  const observations: string[] = [
    `Completed ${metrics.tasksCompletedThisWeek} task${metrics.tasksCompletedThisWeek === 1 ? "" : "s"} in the last 7 days (${metrics.completionRatePercent}% overall completion rate across ${metrics.tasksCompletedTotal + metrics.pendingTasksCount} tracked tasks).`,
    `${metrics.tasksCreatedFromMeetingsTotal} total task${metrics.tasksCreatedFromMeetingsTotal === 1 ? "" : "s"} originated from meetings (averaging ${metrics.avgTasksPerMeeting} tasks per meeting).`,
  ];

  if (metrics.overdueTasksCount > 0) {
    observations.push(
      `${metrics.overdueTasksCount} active task${metrics.overdueTasksCount === 1 ? "" : "s"} currently have an explicit deadline before ${metrics.today}.`
    );
  }
  if (metrics.repeatedlyDelayedTasks.length > 0) {
    observations.push(
      `${metrics.repeatedlyDelayedTasks.length} unfinished task${metrics.repeatedlyDelayedTasks.length === 1 ? "" : "s"} have been carried forward 2 or more times.`
    );
  }
  if (metrics.outstandingCommitmentsCount > 0) {
    observations.push(
      `${metrics.outstandingCommitmentsCount} meeting commitment${metrics.outstandingCommitmentsCount === 1 ? "" : "s"} remain open (${metrics.approachingCommitmentsCount} due within 3 days or past due).`
    );
  }

  const suggestedImprovements: string[] = [];
  if (metrics.overdueTasksCount > 0) {
    suggestedImprovements.push(
      `Review the ${metrics.overdueTasksCount} overdue task${metrics.overdueTasksCount === 1 ? "" : "s"} first and either complete them or renegotiate explicit deadlines.`
    );
  }
  if (metrics.repeatedlyDelayedTasks.length > 0) {
    suggestedImprovements.push(
      `Break down or reschedule repeatedly delayed items (starting with "${metrics.repeatedlyDelayedTasks[0].title}") or mark fixed-date tasks so rollover stays focused.`
    );
  }
  if (metrics.awaitingConfirmationCount > 0) {
    suggestedImprovements.push(
      `Confirm or dismiss the ${metrics.awaitingConfirmationCount} task${metrics.awaitingConfirmationCount === 1 ? "" : "s"} awaiting ownership confirmation.`
    );
  }
  if (suggestedImprovements.length === 0) {
    suggestedImprovements.push(
      "Your active task queue has no overdue or repeatedly delayed items. Continue reviewing meeting-generated tasks promptly after each session."
    );
  }

  const summary = `Between ${metrics.weekStart} and ${metrics.weekEnd}, you completed ${metrics.tasksCompletedThisWeek} tasks with ${metrics.pendingTasksCount} active tasks remaining (${metrics.overdueTasksCount} overdue, ${metrics.tasksCarriedForwardActive} carried forward).`;

  return {
    summary,
    observations,
    suggestedImprovements,
    modelUsed: `mock (${configuredModel})`,
    isMock: true,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateWeeklyAiReview(params: {
  metrics: WeeklyInsightsMetrics;
  primaryModel?: string;
  fallbackModel?: string | null;
  forceMock?: boolean;
}): Promise<WeeklyAiReview> {
  const configuredModel = params.primaryModel || getConfiguredGeminiModel();
  const useMock =
    Boolean(params.forceMock) || isMockModeForced() || !isGeminiConfigured();

  if (useMock) {
    return buildGroundedMockWeeklyReview(params.metrics, configuredModel);
  }

  try {
    const res = await generateGeminiTextWithFallback({
      primaryModel: params.primaryModel,
      fallbackModel: params.fallbackModel,
      responseSchema: GEMINI_WEEKLY_REVIEW_SCHEMA,
      systemInstruction: [
        "You are MeetFlow's Weekly Execution Analyst.",
        "Generate a concise, factual weekly review based STRICTLY on the JSON metrics provided.",
        "Do NOT make unsupported productivity judgments, moralizing remarks, or assumptions about why tasks were delayed.",
        "Every observation must reference the exact numbers provided.",
      ].join("\n"),
      contents: `Weekly Metrics JSON:\n${JSON.stringify(params.metrics, null, 2)}`,
    });

    const parsed = WeeklyReviewOutputSchema.safeParse(JSON.parse(res.text));
    if (parsed.success) {
      return {
        ...parsed.data,
        modelUsed: res.modelUsed,
        isMock: false,
        generatedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Graceful grounded fallback if AI call fails
  }

  return buildGroundedMockWeeklyReview(params.metrics, configuredModel);
}
