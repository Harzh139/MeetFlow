import { describe, expect, it } from "vitest";
import {
  buildGroundedLegendsAdvice,
  computeCaptainsStrategyData,
  computeChaseScoreboardData,
  computeTribalChiefCommandData,
  cornerToArenaMode,
  cornerToManagerPersonality,
  DEFAULT_LEGENDS_CORNER,
  LEGEND_BY_ID,
  LEGENDS_CATALOG,
  LEGENDS_CORNER_OPTIONS,
  LEGENDS_DISCLAIMER,
} from "@/lib/legends";
import { UpdateSettingsSchema } from "@/lib/schema";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

function makeTask(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  return {
    title: `Task ${overrides.id}`,
    description: `Description for ${overrides.id}`,
    assignedPerson: "Harsh",
    assignmentType: "explicit",
    involvedPeople: [],
    category: "mine",
    assignmentConfidence: "high",
    priority: "medium",
    explicitDeadline: null,
    explicitDeadlineRaw: null,
    scheduledDate: "2026-12-17",
    sourceMeetingId: null,
    sourceMeeting: "Weekly Sync",
    supportingContext: "Context",
    status: "pending",
    carryForwardCount: 0,
    rolloverHistory: [],
    confirmed: true,
    fingerprint: `fp-${overrides.id}`,
    createdAt: "2026-12-16T08:00:00Z",
    updatedAt: "2026-12-16T09:00:00Z",
    completedAt: null,
    ...overrides,
  };
}

function makeCommitment(
  overrides: Partial<CommitmentRecord> & { id: string }
): CommitmentRecord {
  return {
    commitment: `Commitment ${overrides.id}`,
    owner: "Harsh",
    sourceMeetingId: null,
    sourceMeeting: "Weekly Sync",
    meetingDate: "2026-12-15",
    expectedDeadline: null,
    expectedDeadlineRaw: null,
    status: "open",
    relatedTaskId: null,
    supportingContext: "I will deliver this",
    createdAt: "2026-12-15T08:00:00Z",
    updatedAt: "2026-12-15T08:00:00Z",
    completedAt: null,
    ...overrides,
  };
}

function makeMeeting(
  overrides: Partial<MeetingRecord> & { id: string }
): MeetingRecord {
  return {
    title: `Meeting ${overrides.id}`,
    meetingDate: "2026-12-17",
    participants: ["Harsh", "Riya"],
    userIdentity: "Harsh",
    transcript: "Sample transcript",
    analysis: {
      executiveSummary: "Summary",
      followUpReport: "Report",
      discussionPoints: [],
      decisions: [],
      blockers: [],
      myActionItems: [],
      otherActionItems: [],
      suggestedActions: [],
      followUps: [],
      commitments: [],
      unresolvedQuestions: [],
    },
    modelUsed: "gemini-2.5-flash",
    isMock: false,
    createdAt: "2026-12-17T08:00:00Z",
    ...overrides,
  };
}

describe("The Legends' Lounge — Theme Tokens, Corner Settings & Real-Data Rooms", () => {
  it("defines all three Legend themes with required labels, taglines, and Choose Your Corner mappings", () => {
    expect(LEGENDS_CATALOG).toHaveLength(3);
    expect(LEGEND_BY_ID.tribal_chief.label).toBe("THE TRIBAL CHIEF");
    expect(LEGEND_BY_ID.tribal_chief.tagline).toBe("OWN THE TABLE");
    expect(LEGEND_BY_ID.chase_master.label).toBe("THE CHASE MASTER");
    expect(LEGEND_BY_ID.chase_master.tagline).toBe("CHASE GREATNESS");
    expect(LEGEND_BY_ID.captain.label).toBe("THE CAPTAIN");
    expect(LEGEND_BY_ID.captain.tagline).toBe("PLAY IT SMART");

    expect(DEFAULT_LEGENDS_CORNER).toBe("all_three");
    expect(LEGENDS_CORNER_OPTIONS.map((o) => o.id)).toEqual([
      "tribal_chief",
      "chase_master",
      "captain",
      "all_three",
    ]);
    expect(cornerToManagerPersonality("tribal_chief")).toBe("tribal_chief");
    expect(cornerToManagerPersonality("chase_master")).toBe("the_chase");
    expect(cornerToManagerPersonality("captain")).toBe("the_captain");
    expect(cornerToManagerPersonality("all_three")).toBe("the_manager");
    expect(cornerToArenaMode("captain")).toBe("captains_room");
  });

  it("validates legendsCorner and dailyEntranceEnabled in UpdateSettingsSchema", () => {
    const valid = UpdateSettingsSchema.safeParse({
      legendsCorner: "chase_master",
      dailyEntranceEnabled: false,
    });
    expect(valid.success).toBe(true);

    const invalid = UpdateSettingsSchema.safeParse({
      legendsCorner: "unknown_corner",
    });
    expect(invalid.success).toBe(false);
  });

  it("computes Tribal Chief Command Centre strictly from real overdue, commitment, and blocking data", () => {
    const today = "2026-12-17";
    const tasks = [
      makeTask({
        id: "t1",
        title: "Ship billing fix",
        priority: "urgent",
        explicitDeadline: "2026-12-15",
        involvedPeople: ["Riya"],
      }),
      makeTask({
        id: "t2",
        title: "Prepare Q4 roadmap",
        priority: "high",
        explicitDeadline: "2026-12-20",
      }),
    ];
    const commitments = [
      makeCommitment({
        id: "c1",
        commitment: "Send API spec to partner",
        expectedDeadline: "2026-12-16",
        status: "at_risk",
      }),
    ];
    const data = computeTribalChiefCommandData({
      tasks,
      meetings: [],
      commitments,
      today,
    });

    expect(data.overdueTasks.map((t) => t.id)).toEqual(["t1"]);
    expect(data.overdueCommitments.map((c) => c.id)).toEqual(["c1"]);
    expect(data.importantPriorities).toHaveLength(2);
    expect(data.tasksBlockingOthers[0]?.task.id).toBe("t1");
    expect(data.headOfTableTask?.id).toBe("t1");
  });

  it("computes Chase Scoreboard daily goals, active streak, best streak, and 7-day consistency", () => {
    const today = "2026-12-17";
    const tasks = [
      makeTask({
        id: "d1",
        status: "completed",
        scheduledDate: "2026-12-17",
        completedAt: "2026-12-17T09:00:00Z",
      }),
      makeTask({
        id: "d2",
        status: "pending",
        scheduledDate: "2026-12-17",
      }),
      makeTask({
        id: "d3",
        status: "completed",
        scheduledDate: "2026-12-16",
        completedAt: "2026-12-16T15:00:00Z",
      }),
      makeTask({
        id: "d4",
        status: "completed",
        scheduledDate: "2026-12-15",
        completedAt: "2026-12-15T11:00:00Z",
      }),
    ];
    const data = computeChaseScoreboardData({ tasks, today });

    expect(data.completedTotal).toBe(3);
    expect(data.completedToday).toBe(1);
    expect(data.dailyGoalTotal).toBe(2);
    expect(data.dailyGoalCompleted).toBe(1);
    expect(data.dailyGoalPercent).toBe(50);
    expect(data.currentStreakDays).toBe(3);
    expect(data.bestStreakDays).toBe(3);
    expect(data.weeklyActiveDays).toBe(3);
    expect(data.last7Days).toHaveLength(7);
  });

  it("computes Captain's Strategy Room pending decisions, blockers, and grounded advice", () => {
    const today = "2026-12-17";
    const meeting = makeMeeting({
      id: "m1",
      title: "Architecture Review",
      analysis: {
        executiveSummary: "Reviewed auth migration.",
        followUpReport: "Report",
        discussionPoints: [],
        decisions: [
          {
            decision: "Approve SSO rollout window",
            rationale: "Unblocks enterprise pilot",
            status: "pending_approval",
            ownerIfMentioned: "Harsh",
            supportingContext: "Need approval by Friday",
          },
        ],
        blockers: [
          {
            title: "Staging webhook secret missing",
            description: "Blocks end-to-end verification",
            impact: "high",
            ownerIfMentioned: "DevOps",
            supportingContext: "Waiting for staging key",
          },
        ],
        myActionItems: [],
        otherActionItems: [],
        suggestedActions: [],
        followUps: [],
        commitments: [],
        unresolvedQuestions: [
          {
            question: "Should we keep legacy tokens for 7 days?",
            context: "Migration safety",
            raisedByIfMentioned: "Riya",
          },
        ],
      },
    });

    const strategy = computeCaptainsStrategyData({
      tasks: [],
      meetings: [meeting],
      commitments: [],
      today,
    });
    expect(strategy.pendingDecisions).toHaveLength(1);
    expect(strategy.blockers).toHaveLength(1);
    expect(strategy.unresolvedQuestions).toHaveLength(1);
    expect(strategy.strategicRecommendations[0]?.title).toContain(
      "Staging webhook secret missing"
    );

    const advice = buildGroundedLegendsAdvice({
      tasks: [
        makeTask({
          id: "t1",
          title: "Resolve staging webhook",
          priority: "urgent",
          explicitDeadline: "2026-12-16",
        }),
      ],
      meetings: [meeting],
      commitments: [],
      today,
      userIdentity: "Harsh",
    });

    expect(advice.disclaimer).toBe(LEGENDS_DISCLAIMER);
    expect(advice.perspectives.tribal_chief.advice).toContain(
      "Resolve staging webhook"
    );
    expect(advice.perspectives.captain.advice).toContain(
      "Staging webhook secret missing"
    );
    expect(advice.perspectives.chase_master.question).toContain("consistently");
  });
});
