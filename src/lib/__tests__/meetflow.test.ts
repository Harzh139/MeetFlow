import { describe, expect, it, afterEach } from "vitest";
import { MeetingAnalysisSchema } from "@/lib/schema";
import { runMockMeetingAnalysis } from "@/lib/mock-analyzer";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  GeminiAnalysisError,
  analyzeMeetingTranscript,
  analyzeWithFallback,
  classifyGeminiError,
  computeBackoffDelay,
  getConfiguredFallbackModel,
  getConfiguredGeminiModel,
  type GenerateRequest,
} from "@/lib/gemini";
import { applyDailyRollover, isTaskOverdue } from "@/lib/rollover";
import { computeTaskFingerprint, findDuplicateTask } from "@/lib/dedup";
import { resolveDeadlineFromMeetingDate } from "@/lib/deadlines";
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
    assignmentType: overrides.assignmentType ?? "explicit",
    involvedPeople: overrides.involvedPeople ?? [],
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
  const originalFallback = process.env.GEMINI_FALLBACK_MODEL;
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModel;

    if (originalFallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = originalFallback;

    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it("defaults GEMINI_MODEL to gemini-4-hydrogen and GEMINI_FALLBACK_MODEL to gemini-3.8-flash", () => {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.8-flash");
    expect(getConfiguredGeminiModel()).toBe("gemini-4-hydrogen");
    expect(getConfiguredFallbackModel()).toBe("gemini-3.8-flash");
  });

  it("respects GEMINI_MODEL and GEMINI_FALLBACK_MODEL environment overrides", () => {
    process.env.GEMINI_MODEL = "custom-primary-model";
    process.env.GEMINI_FALLBACK_MODEL = "custom-fallback-model";
    expect(getConfiguredGeminiModel()).toBe("custom-primary-model");
    expect(getConfiguredFallbackModel()).toBe("custom-fallback-model");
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

describe("Gemini Reliability: Retries, Backoff & Fallback to gemini-3.8-flash", () => {
  const sampleParams = {
    meetingTitle: "Reliability Review",
    meetingDate: "2026-12-10",
    userIdentity: "Harsh",
    participants: ["Harsh", "Priya"],
    transcript:
      "Harsh: We decided to add fallback retries. I will ship the patch by 2026-12-12.",
  };

  const validJsonResponse = JSON.stringify({
    executiveSummary: "Team aligned on adding Gemini fallback and retries.",
    followUpReport: "## Follow-Up\n- Ship retry & fallback patch",
    discussionPoints: [
      {
        topic: "API Reliability",
        summary: "Discussed 503 handling and fallback.",
        keyTakeaways: ["Use exponential backoff and fallback model"],
        speakers: ["Harsh"],
      },
    ],
    decisions: [
      {
        decision: "Add fallback retries",
        rationale: "Mitigate 503 high demand errors.",
        ownerIfMentioned: "Harsh",
        supportingContext: "Harsh: We decided to add fallback retries.",
      },
    ],
    blockers: [],
    myActionItems: [
      {
        title: "Ship the retry and fallback patch",
        description: "Implement retries and fallback to gemini-3.8-flash.",
        assignedPerson: "Harsh",
        assignmentConfidence: "high",
        priority: "high",
        explicitDeadline: "2026-12-12",
        explicitDeadlineRaw: "by 2026-12-12",
        sourceMeeting: "Reliability Review",
        supportingContext: "Harsh: I will ship the patch by 2026-12-12.",
        status: "pending",
      },
    ],
    otherActionItems: [],
    suggestedActions: [],
    unresolvedQuestions: [],
  });

  it("retries primary model twice with exponential backoff + jitter on 503, then falls back to gemini-3.8-flash with identical prompt", async () => {
    const seenRequests: GenerateRequest[] = [];
    const sleepDelays: number[] = [];

    const result = await analyzeWithFallback(
      sampleParams,
      async (req) => {
        seenRequests.push(req);
        if (req.model === "gemini-4-hydrogen") {
          const err = new Error(
            '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
          );
          throw err;
        }
        return validJsonResponse;
      },
      {
        primaryModel: "gemini-4-hydrogen",
        fallbackModel: "gemini-3.8-flash",
        baseDelayMs: 500,
        maxDelayMs: 5000,
        random: () => 0.5, // deterministic 1.0x multiplier
        sleep: async (ms) => {
          sleepDelays.push(ms);
        },
      }
    );

    // 3 attempts on primary (initial + 2 retries), then 1 successful attempt on fallback
    expect(seenRequests.map((r) => r.model)).toEqual([
      "gemini-4-hydrogen",
      "gemini-4-hydrogen",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
    ]);

    // Exponential backoff applied before retry 1 (500ms) and retry 2 (1000ms)
    expect(sleepDelays).toEqual([500, 1000]);

    // Identical system prompt and transcript passed to fallback
    expect(seenRequests[3].systemInstruction).toBe(
      seenRequests[0].systemInstruction
    );
    expect(seenRequests[3].contents).toBe(seenRequests[0].contents);

    expect(result.modelUsed).toBe("gemini-3.8-flash");
    expect(result.primaryModel).toBe("gemini-4-hydrogen");
    expect(result.fallbackUsed).toBe(true);
    expect(result.attempts).toHaveLength(4);
    expect(result.analysis.myActionItems[0].title).toBe(
      "Ship the retry and fallback patch"
    );
  });

  it("succeeds on primary model retry after transient 429 without calling fallback", async () => {
    let calls = 0;
    const result = await analyzeWithFallback(
      sampleParams,
      async (req) => {
        calls++;
        if (calls === 1) {
          throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), {
            status: 429,
          });
        }
        expect(req.model).toBe("gemini-4-hydrogen");
        return validJsonResponse;
      },
      {
        primaryModel: "gemini-4-hydrogen",
        fallbackModel: "gemini-3.8-flash",
        sleep: async () => {},
      }
    );

    expect(calls).toBe(2);
    expect(result.modelUsed).toBe("gemini-4-hydrogen");
    expect(result.fallbackUsed).toBe(false);
  });

  it("does NOT retry or fallback on invalid API key (401/403) or malformed request (400)", async () => {
    const authModels: string[] = [];
    await expect(
      analyzeWithFallback(
        sampleParams,
        async (req) => {
          authModels.push(req.model);
          throw Object.assign(new Error("API_KEY_INVALID"), { status: 401 });
        },
        {
          primaryModel: "gemini-4-hydrogen",
          fallbackModel: "gemini-3.8-flash",
          sleep: async () => {},
        }
      )
    ).rejects.toThrow(/API key was rejected/i);
    expect(authModels).toEqual(["gemini-4-hydrogen"]);

    const badReqModels: string[] = [];
    await expect(
      analyzeWithFallback(
        sampleParams,
        async (req) => {
          badReqModels.push(req.model);
          throw Object.assign(new Error("INVALID_ARGUMENT"), { status: 400 });
        },
        {
          primaryModel: "gemini-4-hydrogen",
          fallbackModel: "gemini-3.8-flash",
          sleep: async () => {},
        }
      )
    ).rejects.toThrow(/rejected the request as invalid/i);
    expect(badReqModels).toEqual(["gemini-4-hydrogen"]);
  });

  it("returns a clean human-readable error without raw API JSON when both primary and fallback fail", async () => {
    let thrown: unknown;
    try {
      await analyzeWithFallback(
        sampleParams,
        async () => {
          throw new Error(
            '{"error":{"code":503,"message":"High demand","status":"UNAVAILABLE"}}'
          );
        },
        {
          primaryModel: "gemini-4-hydrogen",
          fallbackModel: "gemini-3.8-flash",
          sleep: async () => {},
        }
      );
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(GeminiAnalysisError);
    const analysisErr = thrown as GeminiAnalysisError;
    expect(analysisErr.message).toContain("gemini-4-hydrogen");
    expect(analysisErr.message).toContain("gemini-3.8-flash");
    expect(analysisErr.message).toContain("transcript has been preserved");
    expect(analysisErr.message).not.toContain('{"error"');
    expect(analysisErr.attempts).toHaveLength(6); // 3 primary + 3 fallback
    expect(analysisErr.retryable).toBe(true);
  });

  it("computes bounded exponential backoff with jitter and classifies 503 cleanly", () => {
    const low = computeBackoffDelay(0, {
      baseDelayMs: 800,
      maxDelayMs: 8000,
      random: () => 0,
    });
    const high = computeBackoffDelay(0, {
      baseDelayMs: 800,
      maxDelayMs: 8000,
      random: () => 1,
    });
    expect(low).toBe(400);
    expect(high).toBe(1200);

    const classified = classifyGeminiError(
      new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'),
      "gemini-4-hydrogen"
    );
    expect(classified.kind).toBe("transient");
    expect(classified.status).toBe(503);
    expect(classified.userMessage).not.toContain('{"error"');
  });
});

describe("Task Extraction Rules: Meeting-Date Relative Deadlines & Ownership Clarity", () => {
  it("resolves relative deadlines strictly from meetingDate (never current date) and returns null when none mentioned", () => {
    // Meeting on Thursday, 2026-12-03 (distinct from current date 2026-12-10)
    const meetingDate = "2026-12-03";

    expect(
      resolveDeadlineFromMeetingDate("I will send the spec tomorrow.", meetingDate)
    ).toEqual({ dueDate: "2026-12-04", raw: "tomorrow" });

    expect(
      resolveDeadlineFromMeetingDate("Please finish this by Friday.", meetingDate)
    ).toEqual({ dueDate: "2026-12-04", raw: "by Friday" });

    expect(
      resolveDeadlineFromMeetingDate("Let's wrap up next Monday.", meetingDate)
    ).toEqual({ dueDate: "2026-12-07", raw: "next Monday" });

    // No deadline mentioned -> strictly null
    expect(
      resolveDeadlineFromMeetingDate(
        "Harsh will review Priya's pull request with Marcus.",
        meetingDate
      )
    ).toEqual({ dueDate: null, raw: null });
  });

  it("enforces null due_date when no deadline phrasing exists, resolves relative deadlines via meetingDate, separates involvedPeople, and caps unclear ownership confidence", async () => {
    const meetingDate = "2026-12-03"; // Thursday
    const modelOutputWithDrift = JSON.stringify({
      executiveSummary: "Team discussed release tasks.",
      followUpReport: "## Follow-Up",
      discussionPoints: [],
      decisions: [],
      blockers: [],
      myActionItems: [
        {
          title: "Send onboarding guide to Kenji",
          description: "Share SCIM guide with Kenji.",
          assignedPerson: "Harsh",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: ["Harsh", "Kenji"],
          priority: "high",
          // Suppose model mistakenly resolved "tomorrow" using today (2026-12-10 -> 2026-12-11)
          explicitDeadline: "2026-12-11",
          explicitDeadlineRaw: "tomorrow",
          sourceMeeting: "Sync",
          supportingContext: "Harsh: I will send the onboarding guide to Kenji tomorrow.",
          status: "pending",
        },
        {
          title: "Refactor billing query",
          description: "Clean up billing query.",
          assignedPerson: "Harsh",
          assignmentType: "explicit",
          assignmentConfidence: "high",
          involvedPeople: [],
          priority: "medium",
          // Model tried to populate a date even though no deadline was spoken (raw is null)
          explicitDeadline: "2026-12-10",
          explicitDeadlineRaw: null,
          sourceMeeting: "Sync",
          supportingContext: "Harsh: I will refactor the billing query.",
          status: "pending",
        },
      ],
      otherActionItems: [],
      suggestedActions: [
        {
          title: "Draft Legal FAQ summary",
          description: "Either Elena or Marcus could draft this.",
          assignedPerson: "Elena",
          assignmentType: "unclear",
          // Model mistakenly inflated confidence to high because Elena was named
          assignmentConfidence: "high",
          involvedPeople: ["Elena", "Marcus"],
          priority: "low",
          explicitDeadline: null,
          explicitDeadlineRaw: null,
          sourceMeeting: "Sync",
          supportingContext: "Maybe Elena or Marcus can draft a Legal FAQ.",
          status: "pending",
          reasonForSuggestion: "Ambiguous ownership between Elena and Marcus.",
        },
      ],
      unresolvedQuestions: [],
    });

    const result = await analyzeWithFallback(
      {
        meetingTitle: "Sync",
        meetingDate,
        userIdentity: "Harsh",
        participants: ["Harsh", "Kenji", "Elena", "Marcus"],
        transcript: "Harsh: I will send the onboarding guide to Kenji tomorrow.",
      },
      async () => modelOutputWithDrift,
      { sleep: async () => {} }
    );

    const firstTask = result.analysis.myActionItems[0];
    // Corrected deterministically from meetingDate (2026-12-03 + 1 day = 2026-12-04)
    expect(firstTask.explicitDeadline).toBe("2026-12-04");
    // Owner excluded from involvedPeople
    expect(firstTask.involvedPeople).toEqual(["Kenji"]);

    const secondTask = result.analysis.myActionItems[1];
    // No spoken deadline -> due_date forced to null
    expect(secondTask.explicitDeadline).toBeNull();
    expect(secondTask.explicitDeadlineRaw).toBeNull();

    const unclearTask = result.analysis.suggestedActions[0];
    expect(unclearTask.assignmentType).toBe("unclear");
    // Unclear ownership confidence capped at "low"
    expect(unclearTask.assignmentConfidence).toBe("low");
    expect(unclearTask.involvedPeople).toEqual(["Marcus"]);
  });
});
