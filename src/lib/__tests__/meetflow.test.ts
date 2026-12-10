import { describe, expect, it, afterEach } from "vitest";
import { MeetingAnalysisSchema } from "@/lib/schema";
import { runMockMeetingAnalysis } from "@/lib/mock-analyzer";
import {
  DEFAULT_GEMINI_MODEL,
  analyzeMeetingTranscript,
  getConfiguredGeminiModel,
} from "@/lib/gemini";
import { applyDailyRollover, isTaskOverdue } from "@/lib/rollover";
import { computeTaskFingerprint, findDuplicateTask } from "@/lib/dedup";
import type { TaskRecord } from "@/types/meetflow";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  const title = overrides.title ?? "Patch billing export pagination query";
  const assignedPerson =
    overrides.assignedPerson !== undefined ? overrides.assignedPerson : "Harsh";
  return {
    id: overrides.id ?? "task-1",
    title,
    description: overrides.description ?? "Switch offset pagination to cursor pagination.",
    assignedPerson,
    category: overrides.category ?? "mine",
    assignmentConfidence: overrides.assignmentConfidence ?? "high",
    priority: overrides.priority ?? "high",
    explicitDeadline:
      overrides.explicitDeadline !== undefined ? overrides.explicitDeadline : "2026-12-08",
    explicitDeadlineRaw:
      overrides.explicitDeadlineRaw !== undefined ? overrides.explicitDeadlineRaw : "by 2026-12-08",
    scheduledDate: overrides.scheduledDate ?? "2026-12-09",
    sourceMeetingId: overrides.sourceMeetingId ?? "meeting-1",
    sourceMeeting: overrides.sourceMeeting ?? "Q4 Release Sync",
    supportingContext:
      overrides.supportingContext ?? "Harsh: I will patch the billing export pagination query by 2026-12-08.",
    status: overrides.status ?? "pending",
    carryForwardCount: overrides.carryForwardCount ?? 0,
    rolloverHistory: overrides.rolloverHistory ?? [],
    confirmed: overrides.confirmed ?? true,
    fingerprint: overrides.fingerprint ?? computeTaskFingerprint(title, assignedPerson),
    createdAt: overrides.createdAt ?? "2026-12-07T10:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-07T10:00:00.000Z",
    completedAt: overrides.completedAt ?? null,
  };
}

describe("MeetFlow AI Configuration & Schema Validation", () => {
  const originalModel = process.env.GEMINI_MODEL;
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModel;

    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it("defaults GEMINI_MODEL to gemini-4-hydrogen", () => {
    delete process.env.GEMINI_MODEL;
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(getConfiguredGeminiModel()).toBe("gemini-4-hydrogen");
  });

  it("respects GEMINI_MODEL environment override", () => {
    process.env.GEMINI_MODEL = "gemini-4-hydrogen";
    expect(getConfiguredGeminiModel()).toBe("gemini-4-hydrogen");
  });

  it("validates structured analysis output and rejects missing required fields", () => {
    const badPayload = { executiveSummary: "Only summary" };
    const result = MeetingAnalysisSchema.safeParse(badPayload);
    expect(result.success).toBe(false);
  });

  it("runs grounded mock mode when GEMINI_API_KEY is unset without inventing deadlines or owners", async () => {
    delete process.env.GEMINI_API_KEY;
    const response = await analyzeMeetingTranscript({
      meetingTitle: "Checkout Sync",
      meetingDate: "2026-12-10",
      userIdentity: "Harsh",
      participants: ["Harsh", "Priya", "Elena"],
      transcript: `Harsh: We decided to deploy behind a 10% feature flag.
Priya: We are blocked on staging credentials from Security.
Harsh: I will escalate ticket SEC-412 with Security by 2026-12-12.
Priya: I will refactor the Redis pooling config.
Elena: Maybe someone should draft a Legal summary later.
Elena: Do we have EU Legal sign-off yet?`,
    });

    expect(response.isMock).toBe(true);
    expect(response.configuredModel).toBe("gemini-4-hydrogen");
    expect(response.analysis.decisions.length).toBeGreaterThanOrEqual(1);
    expect(response.analysis.blockers.length).toBeGreaterThanOrEqual(1);
    expect(response.analysis.unresolvedQuestions.length).toBe(1);
    expect(response.analysis.myActionItems.length).toBe(1);
    expect(response.analysis.myActionItems[0].explicitDeadline).toBe("2026-12-12");
    expect(response.analysis.otherActionItems.length).toBe(1);
    // Priya did not mention a deadline -> must NOT invent one
    expect(response.analysis.otherActionItems[0].explicitDeadline).toBeNull();
    // Tentative unassigned item goes to suggestedActions with null assignedPerson
    expect(response.analysis.suggestedActions.length).toBe(1);
    expect(response.analysis.suggestedActions[0].assignedPerson).toBeNull();
  });

  it("always produces schema-valid output in runMockMeetingAnalysis", () => {
    const analysis = runMockMeetingAnalysis({
      meetingTitle: "Short Sync",
      meetingDate: "2026-12-10",
      userIdentity: "Harsh",
      participants: ["Harsh"],
      transcript: "Harsh: I will review the pull request today and merge if green.",
    });
    expect(MeetingAnalysisSchema.safeParse(analysis).success).toBe(true);
    expect(analysis.myActionItems[0].sourceMeeting).toBe("Short Sync");
  });
});

describe("Daily Rollover & Explicit Deadline Preservation", () => {
  it("rolls unfinished past-scheduled tasks forward, increments carryForwardCount, and preserves explicitDeadline", () => {
    const unfinishedWithDeadline = makeTask({
      id: "t-deadline",
      scheduledDate: "2026-12-09",
      explicitDeadline: "2026-12-08",
      explicitDeadlineRaw: "by Dec 8",
      carryForwardCount: 1,
      status: "in_progress",
    });

    const completedPastTask = makeTask({
      id: "t-done",
      scheduledDate: "2026-12-08",
      explicitDeadline: "2026-12-08",
      status: "completed",
      carryForwardCount: 0,
    });

    const alreadyTodayTask = makeTask({
      id: "t-today",
      scheduledDate: "2026-12-10",
      explicitDeadline: "2026-12-15",
      status: "pending",
      carryForwardCount: 0,
    });

    const result = applyDailyRollover(
      [unfinishedWithDeadline, completedPastTask, alreadyTodayTask],
      "2026-12-10",
      "2026-12-10T09:00:00.000Z"
    );

    expect(result.rolledTaskIds).toEqual(["t-deadline"]);

    const rolled = result.updatedTasks.find((t) => t.id === "t-deadline")!;
    expect(rolled.scheduledDate).toBe("2026-12-10");
    // Explicit deadline MUST remain strictly unchanged
    expect(rolled.explicitDeadline).toBe("2026-12-08");
    expect(rolled.explicitDeadlineRaw).toBe("by Dec 8");
    expect(rolled.carryForwardCount).toBe(2);
    expect(rolled.rolloverHistory).toHaveLength(1);
    expect(rolled.rolloverHistory[0]).toEqual({
      fromDate: "2026-12-09",
      toDate: "2026-12-10",
      rolledAt: "2026-12-10T09:00:00.000Z",
    });
    expect(isTaskOverdue(rolled, "2026-12-10")).toBe(true);

    // Completed task was NOT rolled over
    const done = result.updatedTasks.find((t) => t.id === "t-done")!;
    expect(done.scheduledDate).toBe("2026-12-08");
    expect(done.carryForwardCount).toBe(0);
    expect(isTaskOverdue(done, "2026-12-10")).toBe(false);

    // Task already scheduled today was NOT rolled over
    const todayTask = result.updatedTasks.find((t) => t.id === "t-today")!;
    expect(todayTask.carryForwardCount).toBe(0);
    expect(isTaskOverdue(todayTask, "2026-12-10")).toBe(false);
  });
});

describe("Duplicate Task Prevention", () => {
  it("flags exact and near-duplicate active tasks while allowing distinct tasks", () => {
    const existing = [
      makeTask({
        id: "t-1",
        title: "Patch billing export pagination query and add integration test",
        assignedPerson: "Harsh",
        status: "pending",
      }),
      makeTask({
        id: "t-2",
        title: "Update customer release notes",
        assignedPerson: "Nadia",
        status: "completed",
      }),
    ];

    // Exact duplicate
    const exactMatch = findDuplicateTask(
      {
        title: "Patch billing export pagination query and add integration test",
        assignedPerson: "Harsh",
      },
      existing
    );
    expect(exactMatch).not.toBeNull();
    expect(exactMatch?.similarity).toBe(1);

    // Near duplicate with slightly rephrased wording
    const nearMatch = findDuplicateTask(
      {
        title: "Patch the billing export pagination query with integration test",
        description: "Add integration test for cursor pagination",
        assignedPerson: "Harsh",
      },
      existing
    );
    expect(nearMatch).not.toBeNull();
    expect(nearMatch?.existingTaskId).toBe("t-1");

    // Distinct task should not be flagged
    const distinct = findDuplicateTask(
      {
        title: "Configure Okta SAML sandbox metadata",
        description: "Share IdP XML with customer team",
        assignedPerson: "Kenji",
      },
      existing
    );
    expect(distinct).toBeNull();

    // Completed task is ignored by default when checking active duplicates
    const completedCheck = findDuplicateTask(
      {
        title: "Update customer release notes",
        assignedPerson: "Nadia",
      },
      existing
    );
    expect(completedCheck).toBeNull();
  });
});
