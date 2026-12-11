import { describe, expect, it } from "vitest";
import {
  ARCADE_MAX_SECONDS,
  ARCADE_STALE_HEARTBEAT_MS,
  ARCADE_WINDOW_MS,
  computeArcadeAllowance,
  mergeIntervals,
  resolveStaleSessions,
} from "@/lib/arcade-time";
import { computeGamificationProfile } from "@/lib/gamification";
import { applyDailyRollover } from "@/lib/rollover";
import type {
  ArcadeSessionRecord,
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

describe("MeetFlow Arcade — Rolling-Window Fair-Play Time Accounting", () => {
  const BASE_NOW = Date.parse("2026-12-11T12:00:00.000Z");

  function makeSession(
    id: string,
    startOffsetSec: number,
    endOffsetSec: number | null,
    opts?: { gameId?: ArcadeSessionRecord["gameId"]; tabId?: string; hbOffsetSec?: number }
  ): ArcadeSessionRecord {
    const startedAt = new Date(BASE_NOW + startOffsetSec * 1000).toISOString();
    const endedAt =
      endOffsetSec === null
        ? null
        : new Date(BASE_NOW + endOffsetSec * 1000).toISOString();
    const hbMs =
      opts?.hbOffsetSec !== undefined
        ? BASE_NOW + opts.hbOffsetSec * 1000
        : endOffsetSec !== null
          ? BASE_NOW + endOffsetSec * 1000
          : BASE_NOW;
    return {
      id,
      gameId: opts?.gameId ?? "snake",
      tabId: opts?.tabId ?? "tab-1",
      startedAt,
      lastHeartbeatAt: new Date(hbMs).toISOString(),
      endedAt,
      endReason: endedAt ? "paused" : null,
    };
  }

  it("grants full 600 seconds when no gameplay occurred in the last 2 hours", () => {
    const oldSession = makeSession("old", -9000, -8400); // >2h ago
    const status = computeArcadeAllowance([oldSession], BASE_NOW);
    expect(status.remainingSeconds).toBe(ARCADE_MAX_SECONDS);
    expect(status.usedSeconds).toBe(0);
    expect(status.isExhausted).toBe(false);
    expect(status.nextAvailableInSeconds).toBeNull();
  });

  it("shares allowance across all games and calculates exact remaining time", () => {
    const s1 = makeSession("s1", -1800, -1560, { gameId: "snake" }); // 240s (4m)
    const s2 = makeSession("s2", -900, -780, { gameId: "2048" }); // 120s (2m)
    const status = computeArcadeAllowance([s1, s2], BASE_NOW);
    expect(status.usedSeconds).toBe(360);
    expect(status.remainingSeconds).toBe(240);
    expect(status.isExhausted).toBe(false);
  });

  it("gradually restores time as older sessions exit the rolling 2-hour window", () => {
    // Session 1: 4 minutes played from 2h02m ago to 1h58m ago
    // Only the last 2 minutes fall inside the rolling 2-hour window!
    const s1 = makeSession("s1", -7320, -7080, { gameId: "minesweeper" });
    // Session 2: 5 minutes played recently
    const s2 = makeSession("s2", -600, -300, { gameId: "reaction" });
    const status = computeArcadeAllowance([s1, s2], BASE_NOW);
    // 120s from s1 + 300s from s2 = 420s used -> 180s remaining
    expect(status.usedSeconds).toBe(420);
    expect(status.remainingSeconds).toBe(180);

    // 2 minutes later, s1 has completely aged out of the 2-hour window
    const statusLater = computeArcadeAllowance([s1, s2], BASE_NOW + 120_000);
    expect(statusLater.usedSeconds).toBe(300);
    expect(statusLater.remainingSeconds).toBe(300);
  });

  it("locks gameplay at 600s and calculates exact countdown to next available minute", () => {
    // Played 10 full minutes starting 30 minutes ago (-1800s to -1200s)
    const s1 = makeSession("s1", -1800, -1200, { gameId: "snake" });
    const status = computeArcadeAllowance([s1], BASE_NOW);
    expect(status.isExhausted).toBe(true);
    expect(status.remainingSeconds).toBe(0);
    // First second of s1 ages out at (-1800 + 7200) = +5400s from BASE_NOW (+1s for 1s available)
    expect(status.nextAvailableInSeconds).toBe(5401);
    // First full minute (60s) ages out at (-1800 + 60 + 7200) = +5460s from BASE_NOW
    expect(status.nextMinuteInSeconds).toBe(5460);
  });

  it("merges overlapping intervals so multi-tab races never double-count time", () => {
    const merged = mergeIntervals([
      { startMs: 1000, endMs: 5000 },
      { startMs: 3000, endMs: 7000 },
    ]);
    expect(merged).toEqual([{ startMs: 1000, endMs: 7000 }]);

    const tabA = makeSession("a", -300, -100, { tabId: "tab-a" });
    const tabB = makeSession("b", -250, -50, { tabId: "tab-b" });
    const status = computeArcadeAllowance([tabA, tabB], BASE_NOW);
    // Union is [-300, -50] = 250s, NOT 200+200=400s
    expect(status.usedSeconds).toBe(250);
    expect(status.remainingSeconds).toBe(350);
  });

  it("auto-closes crashed/stale sessions at lastHeartbeatAt so idle time is never charged", () => {
    // Started 5 minutes ago, browser crashed 4 minutes ago (heartbeat 240s ago > 35s timeout)
    const crashed = makeSession("crashed", -300, null, { hbOffsetSec: -240 });
    expect(240_000).toBeGreaterThan(ARCADE_STALE_HEARTBEAT_MS);
    const { closedStaleIds } = resolveStaleSessions([crashed], BASE_NOW);
    expect(closedStaleIds).toEqual(["crashed"]);

    const status = computeArcadeAllowance([crashed], BASE_NOW);
    // Only the 60s before crash are counted, NOT the 4 minutes after crash
    expect(status.usedSeconds).toBe(60);
    expect(status.remainingSeconds).toBe(540);
    expect(status.activeSession).toBeNull();
  });

  it("keeps rolling window constant at 2 hours", () => {
    expect(ARCADE_WINDOW_MS).toBe(7_200_000);
  });
});

describe("MeetFlow Gamification & Task Carryover Guarantees", () => {
  it("computes XP strictly from real completed work with zero idle reward", () => {
    const empty = computeGamificationProfile({
      tasks: [],
      meetings: [],
      commitments: [],
      today: "2026-12-11",
    });
    expect(empty.totalXp).toBe(0);
    expect(empty.achievements.every((a) => !a.unlocked)).toBe(true);

    const completedTask: TaskRecord = {
      id: "t-1",
      title: "Ship API",
      description: "Deploy API",
      assignedPerson: "Harsh",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority: "high",
      explicitDeadline: "2026-12-12",
      explicitDeadlineRaw: "tomorrow",
      scheduledDate: "2026-12-11",
      sourceMeetingId: "m-1",
      sourceMeeting: "Standup",
      supportingContext: "Ship tomorrow",
      status: "completed",
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: true,
      fingerprint: "fp1",
      createdAt: "2026-12-11T09:00:00Z",
      updatedAt: "2026-12-11T10:00:00Z",
      completedAt: "2026-12-11T10:00:00Z",
    };

    const commitment: CommitmentRecord = {
      id: "c-1",
      commitment: "Deliver spec",
      owner: "Harsh",
      sourceMeetingId: "m-1",
      sourceMeeting: "Standup",
      meetingDate: "2026-12-11",
      expectedDeadline: "2026-12-12",
      expectedDeadlineRaw: "tomorrow",
      status: "completed",
      relatedTaskId: "t-1",
      supportingContext: "I will deliver spec",
      createdAt: "2026-12-11T09:00:00Z",
      updatedAt: "2026-12-11T10:00:00Z",
      completedAt: "2026-12-11T10:00:00Z",
    };

    const profile = computeGamificationProfile({
      tasks: [completedTask],
      meetings: [] as MeetingRecord[],
      commitments: [commitment],
      today: "2026-12-11",
    });
    expect(profile.totalXp).toBeGreaterThan(0);
    expect(
      profile.achievements.find((a) => a.id === "first_task")?.unlocked
    ).toBe(true);
    expect(
      profile.achievements.find((a) => a.id === "commitment_keeper")?.unlocked
    ).toBe(true);
  });

  it("preserves original ID, owner, description, and explicit deadline on carryover without duplicates", () => {
    const task: TaskRecord = {
      id: "orig-id-123",
      title: "Finalize Q4 budget",
      description: "Review with finance",
      assignedPerson: "Harsh",
      assignmentType: "explicit",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority: "high",
      explicitDeadline: "2026-12-15",
      explicitDeadlineRaw: "Dec 15",
      scheduledDate: "2026-12-10",
      sourceMeetingId: null,
      sourceMeeting: "Budget Sync",
      supportingContext: "By Dec 15",
      status: "pending",
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: true,
      fingerprint: "fp-budget",
      createdAt: "2026-12-09T09:00:00Z",
      updatedAt: "2026-12-09T09:00:00Z",
      completedAt: null,
    };

    const first = applyDailyRollover([task], "2026-12-11", "2026-12-11T09:00:00Z");
    expect(first.updatedTasks).toHaveLength(1);
    const rolled = first.updatedTasks[0];
    expect(rolled.id).toBe("orig-id-123");
    expect(rolled.explicitDeadline).toBe("2026-12-15");
    expect(rolled.scheduledDate).toBe("2026-12-11");
    expect(rolled.assignedPerson).toBe("Harsh");
    expect(rolled.description).toBe("Review with finance");
    expect(rolled.carryForwardCount).toBe(1);

    // Idempotent second run on same day creates no duplicates and no extra carry-forward
    const second = applyDailyRollover(
      first.updatedTasks,
      "2026-12-11",
      "2026-12-11T10:00:00Z"
    );
    expect(second.rolledTaskIds).toHaveLength(0);
    expect(second.updatedTasks[0].carryForwardCount).toBe(1);
  });
});
