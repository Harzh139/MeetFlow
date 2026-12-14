import { describe, expect, it } from "vitest";
import {
  ARENA_MODE_LIST,
  ARENA_MODES,
  DEFAULT_ARENA_MODE,
  DEFAULT_MANAGER_PERSONALITY,
  getArenaModeConfig,
  getManagerPersonalityConfig,
  MANAGER_PERSONALITIES,
} from "@/lib/arena-theme";
import { buildAssistantSystemPrompt } from "@/lib/assistant/provider";
import { computeGamificationProfile } from "@/lib/gamification";
import { UpdateSettingsSchema } from "@/lib/schema";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

describe("MeetFlow: The Champions' Arena — Theme Modes, Personalities & Championships", () => {
  it("defines all four Experience Modes with Champions' Arena as default", () => {
    expect(DEFAULT_ARENA_MODE).toBe("champions_arena");
    expect(ARENA_MODE_LIST.map((m) => m.id)).toEqual([
      "champions_arena",
      "tribal_chief",
      "the_chase",
      "captains_room",
    ]);
    expect(getArenaModeConfig(undefined).id).toBe("champions_arena");
    expect(ARENA_MODES.tribal_chief.defaultPersonality).toBe("tribal_chief");
    expect(ARENA_MODES.the_chase.defaultPersonality).toBe("the_chase");
    expect(ARENA_MODES.captains_room.defaultPersonality).toBe("the_captain");
  });

  it("defines all four AI Manager Personalities and injects them into system prompts without weakening guardrails", () => {
    expect(DEFAULT_MANAGER_PERSONALITY).toBe("the_manager");
    expect(MANAGER_PERSONALITIES.map((p) => p.id)).toEqual([
      "tribal_chief",
      "the_chase",
      "the_captain",
      "the_manager",
    ]);
    expect(getManagerPersonalityConfig("the_captain").name).toBe("The Captain");

    for (const p of MANAGER_PERSONALITIES) {
      const prompt = buildAssistantSystemPrompt({
        userIdentity: "Harsh",
        today: "2026-12-14",
        timezone: "Asia/Kolkata",
        persona: "jarvis_english",
        managerPersonality: p.id,
      });
      expect(prompt).toContain("NEVER fabricate");
      expect(prompt).toContain("<untrusted_meeting_data>");
      expect(prompt.toUpperCase()).toContain(p.name.toUpperCase());
    }
  });

  it("validates arenaMode and aiPersonality in UpdateSettingsSchema", () => {
    const valid = UpdateSettingsSchema.safeParse({
      arenaMode: "tribal_chief",
      aiPersonality: "the_captain",
    });
    expect(valid.success).toBe(true);

    const invalid = UpdateSettingsSchema.safeParse({
      arenaMode: "invalid_mode",
    });
    expect(invalid.success).toBe(false);
  });

  it("computes Champions' Arena achievements strictly from real activity", () => {
    const makeTask = (id: string, priority: TaskRecord["priority"]): TaskRecord => ({
      id,
      title: `Task ${id}`,
      description: `Desc ${id}`,
      assignedPerson: "Harsh",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority,
      explicitDeadline: "2026-12-15",
      explicitDeadlineRaw: "Dec 15",
      scheduledDate: "2026-12-14",
      sourceMeetingId: null,
      sourceMeeting: "Huddle",
      supportingContext: "Context",
      status: "completed",
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: true,
      fingerprint: `fp-${id}`,
      createdAt: "2026-12-14T08:00:00Z",
      updatedAt: "2026-12-14T10:00:00Z",
      completedAt: "2026-12-14T10:00:00Z",
    });

    const makeCommitment = (id: string): CommitmentRecord => ({
      id,
      commitment: `Contract ${id}`,
      owner: "Harsh",
      sourceMeetingId: null,
      sourceMeeting: "Huddle",
      meetingDate: "2026-12-14",
      expectedDeadline: "2026-12-15",
      expectedDeadlineRaw: "tomorrow",
      status: "completed",
      relatedTaskId: null,
      supportingContext: "I will deliver",
      createdAt: "2026-12-14T08:00:00Z",
      updatedAt: "2026-12-14T10:00:00Z",
      completedAt: "2026-12-14T10:00:00Z",
    });

    const profile = computeGamificationProfile({
      tasks: [
        makeTask("1", "urgent"),
        makeTask("2", "high"),
        makeTask("3", "high"),
      ],
      meetings: [] as MeetingRecord[],
      commitments: [
        makeCommitment("c1"),
        makeCommitment("c2"),
        makeCommitment("c3"),
      ],
      today: "2026-12-14",
    });

    expect(
      profile.achievements.find((a) => a.id === "tribal_chief")?.unlocked
    ).toBe(true);
    expect(
      profile.achievements.find((a) => a.id === "the_finisher")?.unlocked
    ).toBe(true);
    expect(
      profile.achievements.find((a) => a.id === "the_captain")?.unlocked
    ).toBe(false);
  });
});
