import { addCalendarDays, isTaskOverdue } from "@/lib/rollover";
import type {
  ArenaMode,
  BlockerImpact,
  CommitmentRecord,
  LegendId,
  LegendPerspective,
  LegendsAdviceResponse,
  LegendsCorner,
  ManagerPersonality,
  MeetingRecord,
  TaskPriority,
  TaskRecord,
} from "@/types/meetflow";

export const DEFAULT_LEGENDS_CORNER: LegendsCorner = "all_three";

export const LEGENDS_DISCLAIMER =
  "Creative inspiration themes only — not official partnerships, endorsements, or quotes from real individuals. Perspectives are fictional and grounded solely in your real MeetFlow workspace data.";

export interface LegendThemeTokens {
  id: LegendId;
  inspirationName: string;
  label: string;
  tagline: string;
  roomTitle: string;
  roomSubtitle: string;
  adviceQuestion: string;
  description: string;
  cornerName: string;
  mappedPersonality: ManagerPersonality;
  mappedArenaMode: ArenaMode;
  palette: {
    primary: string;
    secondary: string;
    tertiary: string;
    surface: string;
    border: string;
    glow: string;
    badgeBg: string;
    badgeText: string;
    gradient: string;
  };
  cssPrefix: string;
}

export const LEGENDS_CATALOG: LegendThemeTokens[] = [
  {
    id: "tribal_chief",
    inspirationName: "Roman Reigns",
    label: "THE TRIBAL CHIEF",
    tagline: "OWN THE TABLE",
    roomTitle: "Tribal Chief's Command Centre",
    roomSubtitle:
      "Pending commitments, overdue responsibilities, top priorities & tasks blocking others.",
    adviceQuestion: "Which responsibility should I take ownership of immediately?",
    description:
      "Commanding accountability theme in obsidian black, dark crimson, and metallic gold.",
    cornerName: "Tribal Chief",
    mappedPersonality: "tribal_chief",
    mappedArenaMode: "tribal_chief",
    palette: {
      primary: "#d4af37",
      secondary: "#dc2626",
      tertiary: "#09070a",
      surface: "var(--legend-roman-surface)",
      border: "var(--legend-roman-border)",
      glow: "var(--legend-roman-glow)",
      badgeBg: "rgba(185, 28, 28, 0.22)",
      badgeText: "#f3cf65",
      gradient:
        "linear-gradient(145deg, #09070a 0%, #1c0b0e 52%, #2b1a0c 100%)",
    },
    cssPrefix: "legend-roman",
  },
  {
    id: "chase_master",
    inspirationName: "Virat Kohli",
    label: "THE CHASE MASTER",
    tagline: "CHASE GREATNESS",
    roomTitle: "The Chase Scoreboard",
    roomSubtitle:
      "Completed tasks, daily goals, consistency, active streaks & weekly performance.",
    adviceQuestion: "What should I focus on consistently to make progress?",
    description:
      "Energetic performance theme in deep stadium green, charcoal, and crisp white.",
    cornerName: "Chase Master",
    mappedPersonality: "the_chase",
    mappedArenaMode: "the_chase",
    palette: {
      primary: "#22c55e",
      secondary: "#f8fafc",
      tertiary: "#0b130f",
      surface: "var(--legend-virat-surface)",
      border: "var(--legend-virat-border)",
      glow: "var(--legend-virat-glow)",
      badgeBg: "rgba(22, 163, 74, 0.2)",
      badgeText: "#4ade80",
      gradient:
        "linear-gradient(145deg, #07110b 0%, #0d2618 55%, #11181c 100%)",
    },
    cssPrefix: "legend-virat",
  },
  {
    id: "captain",
    inspirationName: "MS Dhoni",
    label: "THE CAPTAIN",
    tagline: "PLAY IT SMART",
    roomTitle: "Captain's Strategy Room",
    roomSubtitle:
      "Pending decisions, upcoming meetings, active blockers & tactical recommendations.",
    adviceQuestion: "What is the smartest next decision?",
    description:
      "Calm, minimal strategic theme in deep charcoal, muted gold, and subtle forest green.",
    cornerName: "Captain",
    mappedPersonality: "the_captain",
    mappedArenaMode: "captains_room",
    palette: {
      primary: "#c8a962",
      secondary: "#2d6a4f",
      tertiary: "#0e1116",
      surface: "var(--legend-dhoni-surface)",
      border: "var(--legend-dhoni-border)",
      glow: "var(--legend-dhoni-glow)",
      badgeBg: "rgba(200, 169, 98, 0.16)",
      badgeText: "#e2c987",
      gradient:
        "linear-gradient(145deg, #0d1015 0%, #161b22 58%, #13221c 100%)",
    },
    cssPrefix: "legend-dhoni",
  },
];

export const LEGEND_BY_ID: Record<LegendId, LegendThemeTokens> = {
  tribal_chief: LEGENDS_CATALOG[0],
  chase_master: LEGENDS_CATALOG[1],
  captain: LEGENDS_CATALOG[2],
};

export interface LegendsCornerOption {
  id: LegendsCorner;
  label: string;
  tagline: string;
  description: string;
  swatches: [string, string, string];
  mappedPersonality: ManagerPersonality;
  mappedArenaMode: ArenaMode;
}

export const LEGENDS_CORNER_OPTIONS: LegendsCornerOption[] = [
  {
    id: "tribal_chief",
    label: "Tribal Chief",
    tagline: "OWN THE TABLE",
    description:
      "Direct, accountability-first AI tone & dashboard emphasis on overdue ownership and top priorities.",
    swatches: ["#09070a", "#dc2626", "#d4af37"],
    mappedPersonality: "tribal_chief",
    mappedArenaMode: "tribal_chief",
  },
  {
    id: "chase_master",
    label: "Chase Master",
    tagline: "CHASE GREATNESS",
    description:
      "Energetic, disciplined AI tone & dashboard emphasis on daily targets, streaks, and consistency.",
    swatches: ["#0b130f", "#22c55e", "#f8fafc"],
    mappedPersonality: "the_chase",
    mappedArenaMode: "the_chase",
  },
  {
    id: "captain",
    label: "Captain",
    tagline: "PLAY IT SMART",
    description:
      "Calm, analytical AI tone & dashboard emphasis on pending decisions, blockers, and composed strategy.",
    swatches: ["#0e1116", "#c8a962", "#2d6a4f"],
    mappedPersonality: "the_captain",
    mappedArenaMode: "captains_room",
  },
  {
    id: "all_three",
    label: "All Three",
    tagline: "THE FULL LOUNGE",
    description:
      "Balanced Manager AI tone with equal visibility across all three Legends' rooms and perspectives.",
    swatches: ["#d4af37", "#22c55e", "#dc2626"],
    mappedPersonality: "the_manager",
    mappedArenaMode: "champions_arena",
  },
];

export function getLegendsCornerConfig(
  corner?: LegendsCorner | null
): LegendsCornerOption {
  return (
    LEGENDS_CORNER_OPTIONS.find((c) => c.id === corner) ??
    LEGENDS_CORNER_OPTIONS[3]
  );
}

export function cornerToManagerPersonality(
  corner?: LegendsCorner | null
): ManagerPersonality {
  return getLegendsCornerConfig(corner).mappedPersonality;
}

export function cornerToArenaMode(corner?: LegendsCorner | null): ArenaMode {
  return getLegendsCornerConfig(corner).mappedArenaMode;
}

// ---------------------------------------------------------------------------
// Real-Data Analytics for the Three Interactive Character Rooms
// ---------------------------------------------------------------------------

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const IMPACT_WEIGHT: Record<BlockerImpact, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function sortTasksByUrgency(tasks: TaskRecord[], today: string): TaskRecord[] {
  return [...tasks].sort((a, b) => {
    const aOver = isTaskOverdue(a, today) ? 1 : 0;
    const bOver = isTaskOverdue(b, today) ? 1 : 0;
    if (aOver !== bOver) return bOver - aOver;
    if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    }
    if (a.explicitDeadline && b.explicitDeadline) {
      return a.explicitDeadline.localeCompare(b.explicitDeadline);
    }
    if (a.explicitDeadline) return -1;
    if (b.explicitDeadline) return 1;
    return a.scheduledDate.localeCompare(b.scheduledDate);
  });
}

export interface TribalChiefCommandData {
  overdueTasks: TaskRecord[];
  overdueCommitments: CommitmentRecord[];
  pendingCommitments: CommitmentRecord[];
  importantPriorities: TaskRecord[];
  tasksBlockingOthers: Array<{
    task: TaskRecord;
    blockedPeople: string[];
    reason: string;
  }>;
  highImpactBlockers: Array<{
    title: string;
    description: string;
    impact: BlockerImpact;
    owner: string | null;
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
  }>;
  headOfTableTask: TaskRecord | null;
}

export function computeTribalChiefCommandData(params: {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
}): TribalChiefCommandData {
  const { tasks, meetings, commitments, today } = params;
  const openTasks = tasks.filter((t) => t.status !== "completed");
  const rankedOpen = sortTasksByUrgency(openTasks, today);

  const overdueTasks = rankedOpen.filter((t) => isTaskOverdue(t, today));

  const pendingCommitments = commitments
    .filter((c) => c.status === "open" || c.status === "at_risk")
    .sort((a, b) => {
      if (a.status === "at_risk" && b.status !== "at_risk") return -1;
      if (b.status === "at_risk" && a.status !== "at_risk") return 1;
      if (a.expectedDeadline && b.expectedDeadline) {
        return a.expectedDeadline.localeCompare(b.expectedDeadline);
      }
      if (a.expectedDeadline) return -1;
      if (b.expectedDeadline) return 1;
      return b.meetingDate.localeCompare(a.meetingDate);
    });

  const overdueCommitments = pendingCommitments.filter(
    (c) => c.expectedDeadline !== null && c.expectedDeadline < today
  );

  const importantPriorities = rankedOpen.filter(
    (t) => t.priority === "urgent" || t.priority === "high"
  );

  const blockerKeywords = /\b(block|blocking|blocked|dependency|waiting on|unblock|handoff|approval)\b/i;

  const tasksBlockingOthers = rankedOpen
    .filter(
      (t) =>
        t.involvedPeople.length > 0 ||
        blockerKeywords.test(t.title) ||
        blockerKeywords.test(t.description) ||
        blockerKeywords.test(t.supportingContext)
    )
    .map((task) => {
      const hasPeople = task.involvedPeople.length > 0;
      const reason = hasPeople
        ? `Involves ${task.involvedPeople.join(", ")}`
        : "Flagged as dependency / blocker in context";
      return {
        task,
        blockedPeople: task.involvedPeople,
        reason,
      };
    });

  const highImpactBlockers: TribalChiefCommandData["highImpactBlockers"] = [];
  for (const m of meetings) {
    for (const b of m.analysis?.blockers ?? []) {
      if (b.impact === "high" || b.impact === "medium") {
        highImpactBlockers.push({
          title: b.title,
          description: b.description,
          impact: b.impact,
          owner: b.ownerIfMentioned,
          meetingId: m.id,
          meetingTitle: m.title,
          meetingDate: m.meetingDate,
        });
      }
    }
  }
  highImpactBlockers.sort(
    (a, b) =>
      IMPACT_WEIGHT[b.impact] - IMPACT_WEIGHT[a.impact] ||
      b.meetingDate.localeCompare(a.meetingDate)
  );

  return {
    overdueTasks,
    overdueCommitments,
    pendingCommitments,
    importantPriorities,
    tasksBlockingOthers,
    highImpactBlockers: highImpactBlockers.slice(0, 6),
    headOfTableTask: rankedOpen[0] ?? null,
  };
}

export interface ChaseScoreboardData {
  completedTotal: number;
  completedToday: number;
  completedThisWeek: number;
  dailyGoalTotal: number;
  dailyGoalCompleted: number;
  dailyGoalPercent: number;
  todayTasks: TaskRecord[];
  recentCompleted: TaskRecord[];
  weeklyActiveDays: number;
  currentStreakDays: number;
  bestStreakDays: number;
  onTimeRatePercent: number;
  weeklyCreatedCount: number;
  weeklyCompletionRatePercent: number;
  last7Days: Array<{
    date: string;
    shortDay: string;
    completed: number;
    created: number;
  }>;
}

function getShortWeekday(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso.slice(5);
  const d = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

export function computeChaseScoreboardData(params: {
  tasks: TaskRecord[];
  today: string;
}): ChaseScoreboardData {
  const { tasks, today } = params;
  const weekStart = addCalendarDays(today, -6);

  const completedTasks = tasks.filter((t) => t.status === "completed");
  const completionDayMap = new Map<string, number>();

  for (const t of completedTasks) {
    const day = (t.completedAt ?? t.updatedAt).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      completionDayMap.set(day, (completionDayMap.get(day) ?? 0) + 1);
    }
  }

  const completedToday = completionDayMap.get(today) ?? 0;

  let completedThisWeek = 0;
  let weeklyActiveDays = 0;
  const last7Days: ChaseScoreboardData["last7Days"] = [];

  for (let offset = -6; offset <= 0; offset++) {
    const date = addCalendarDays(today, offset);
    const completed = completionDayMap.get(date) ?? 0;
    const created = tasks.filter((t) => t.createdAt.slice(0, 10) === date).length;
    completedThisWeek += completed;
    if (completed > 0) weeklyActiveDays += 1;
    last7Days.push({
      date,
      shortDay: getShortWeekday(date),
      completed,
      created,
    });
  }

  // Daily goal: tasks scheduled for today OR completed today
  const todayTasks = tasks.filter(
    (t) =>
      t.scheduledDate === today ||
      (t.status === "completed" &&
        (t.completedAt ?? t.updatedAt).slice(0, 10) === today)
  );
  const dailyGoalCompleted = todayTasks.filter(
    (t) => t.status === "completed"
  ).length;
  const dailyGoalTotal = todayTasks.length;
  const dailyGoalPercent =
    dailyGoalTotal > 0
      ? Math.round((dailyGoalCompleted / dailyGoalTotal) * 100)
      : completedToday > 0
        ? 100
        : 0;

  // Current streak: consecutive days ending today (or yesterday if today hasn't had a completion yet)
  let currentStreakDays = 0;
  let cursor = completionDayMap.has(today) ? today : addCalendarDays(today, -1);
  while (completionDayMap.has(cursor)) {
    currentStreakDays += 1;
    cursor = addCalendarDays(cursor, -1);
  }

  // Best streak across all recorded completion days
  const sortedDays = Array.from(completionDayMap.keys()).sort();
  let bestStreakDays = 0;
  let running = 0;
  for (let i = 0; i < sortedDays.length; i++) {
    if (i === 0) {
      running = 1;
    } else {
      const expectedNext = addCalendarDays(sortedDays[i - 1], 1);
      running = sortedDays[i] === expectedNext ? running + 1 : 1;
    }
    if (running > bestStreakDays) bestStreakDays = running;
  }

  // On-time rate
  const withDeadlines = completedTasks.filter((t) => t.explicitDeadline);
  let onTimeRatePercent = 100;
  if (withDeadlines.length > 0) {
    const onTime = withDeadlines.filter((t) => {
      const doneDay = (t.completedAt ?? t.updatedAt).slice(0, 10);
      return doneDay <= (t.explicitDeadline ?? doneDay);
    }).length;
    onTimeRatePercent = Math.round((onTime / withDeadlines.length) * 100);
  } else if (tasks.length > 0) {
    onTimeRatePercent = Math.round((completedTasks.length / tasks.length) * 100);
  }

  const weeklyCreatedCount = tasks.filter((t) => {
    const d = t.createdAt.slice(0, 10);
    return d >= weekStart && d <= today;
  }).length;

  const weeklyCompletionRatePercent =
    weeklyCreatedCount > 0
      ? Math.min(100, Math.round((completedThisWeek / weeklyCreatedCount) * 100))
      : completedThisWeek > 0
        ? 100
        : 0;

  const recentCompleted = [...completedTasks]
    .sort((a, b) =>
      (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt)
    )
    .slice(0, 8);

  return {
    completedTotal: completedTasks.length,
    completedToday,
    completedThisWeek,
    dailyGoalTotal,
    dailyGoalCompleted,
    dailyGoalPercent,
    todayTasks,
    recentCompleted,
    weeklyActiveDays,
    currentStreakDays,
    bestStreakDays,
    onTimeRatePercent,
    weeklyCreatedCount,
    weeklyCompletionRatePercent,
    last7Days,
  };
}

export interface CaptainsStrategyData {
  pendingDecisions: Array<{
    decision: string;
    rationale: string;
    owner: string | null;
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
  }>;
  recentDecisions: Array<{
    decision: string;
    rationale: string;
    status: "finalized" | "pending_approval";
    owner: string | null;
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
  }>;
  unresolvedQuestions: Array<{
    question: string;
    context: string;
    raisedBy: string | null;
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
  }>;
  upcomingMeetings: Array<{
    meetingId: string;
    title: string;
    meetingDate: string;
    participantsCount: number;
    openFollowUpsCount: number;
    openTasksCount: number;
    isFuture: boolean;
  }>;
  blockers: Array<{
    title: string;
    description: string;
    impact: BlockerImpact;
    owner: string | null;
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
  }>;
  strategicRecommendations: Array<{
    title: string;
    detail: string;
    priority: "high" | "medium" | "low";
  }>;
}

export function computeCaptainsStrategyData(params: {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
}): CaptainsStrategyData {
  const { tasks, meetings, commitments, today } = params;
  const sortedMeetings = [...meetings].sort((a, b) =>
    b.meetingDate.localeCompare(a.meetingDate)
  );

  const pendingDecisions: CaptainsStrategyData["pendingDecisions"] = [];
  const recentDecisions: CaptainsStrategyData["recentDecisions"] = [];
  const unresolvedQuestions: CaptainsStrategyData["unresolvedQuestions"] = [];
  const blockers: CaptainsStrategyData["blockers"] = [];

  for (const m of sortedMeetings) {
    for (const d of m.analysis?.decisions ?? []) {
      const status = d.status ?? "finalized";
      const entry = {
        decision: d.decision,
        rationale: d.rationale,
        status,
        owner: d.ownerIfMentioned,
        meetingId: m.id,
        meetingTitle: m.title,
        meetingDate: m.meetingDate,
      };
      recentDecisions.push(entry);
      if (status === "pending_approval") {
        pendingDecisions.push({
          decision: d.decision,
          rationale: d.rationale,
          owner: d.ownerIfMentioned,
          meetingId: m.id,
          meetingTitle: m.title,
          meetingDate: m.meetingDate,
        });
      }
    }

    for (const q of m.analysis?.unresolvedQuestions ?? []) {
      unresolvedQuestions.push({
        question: q.question,
        context: q.context,
        raisedBy: q.raisedByIfMentioned,
        meetingId: m.id,
        meetingTitle: m.title,
        meetingDate: m.meetingDate,
      });
    }

    for (const b of m.analysis?.blockers ?? []) {
      blockers.push({
        title: b.title,
        description: b.description,
        impact: b.impact,
        owner: b.ownerIfMentioned,
        meetingId: m.id,
        meetingTitle: m.title,
        meetingDate: m.meetingDate,
      });
    }
  }

  blockers.sort(
    (a, b) =>
      IMPACT_WEIGHT[b.impact] - IMPACT_WEIGHT[a.impact] ||
      b.meetingDate.localeCompare(a.meetingDate)
  );

  const upcomingMeetings = sortedMeetings.slice(0, 6).map((m) => ({
    meetingId: m.id,
    title: m.title,
    meetingDate: m.meetingDate,
    participantsCount: m.participants.length,
    openFollowUpsCount: m.analysis?.followUps?.length ?? 0,
    openTasksCount: tasks.filter(
      (t) => t.sourceMeetingId === m.id && t.status !== "completed"
    ).length,
    isFuture: m.meetingDate >= today,
  }));

  // Grounded strategic recommendations
  const strategicRecommendations: CaptainsStrategyData["strategicRecommendations"] =
    [];
  const highBlockers = blockers.filter((b) => b.impact === "high");
  const openTasks = tasks.filter((t) => t.status !== "completed");
  const overdueTasks = openTasks.filter((t) => isTaskOverdue(t, today));
  const atRiskCommitments = commitments.filter((c) => c.status === "at_risk");
  const repeatedlyRolled = openTasks.filter((t) => t.carryForwardCount >= 2);

  if (highBlockers.length > 0) {
    strategicRecommendations.push({
      title: `Resolve high-impact blocker: "${highBlockers[0].title}"`,
      detail: `Raised in "${highBlockers[0].meetingTitle}" (${highBlockers[0].meetingDate}). Clearing this first removes downstream drag.`,
      priority: "high",
    });
  }

  if (pendingDecisions.length > 0) {
    strategicRecommendations.push({
      title: `Close ${pendingDecisions.length} pending approval decision${pendingDecisions.length === 1 ? "" : "s"}`,
      detail: `Start with "${pendingDecisions[0].decision}" from "${pendingDecisions[0].meetingTitle}".`,
      priority: "high",
    });
  }

  if (atRiskCommitments.length > 0) {
    strategicRecommendations.push({
      title: `Stabilize at-risk commitment: "${atRiskCommitments[0].commitment}"`,
      detail: `Owner: ${atRiskCommitments[0].owner}${atRiskCommitments[0].expectedDeadline ? ` · Due ${atRiskCommitments[0].expectedDeadline}` : ""}. Confirm scope or timeline proactively.`,
      priority: "high",
    });
  }

  if (repeatedlyRolled.length > 0) {
    strategicRecommendations.push({
      title: `Re-scope carried-forward task: "${repeatedlyRolled[0].title}"`,
      detail: `Carried forward ${repeatedlyRolled[0].carryForwardCount}× — break it into a 20-minute first milestone or explicitly defer it.`,
      priority: "medium",
    });
  }

  if (overdueTasks.length > 0 && strategicRecommendations.length < 3) {
    strategicRecommendations.push({
      title: `Protect deadlines on ${overdueTasks.length} overdue task${overdueTasks.length === 1 ? "" : "s"}`,
      detail: `Prioritize "${overdueTasks[0].title}" (due ${overdueTasks[0].explicitDeadline}) before taking on new work.`,
      priority: "high",
    });
  }

  if (strategicRecommendations.length === 0) {
    strategicRecommendations.push({
      title: "Board is composed and clear",
      detail:
        "No high-impact blockers or pending approvals detected. Use the calm window to review upcoming meetings and lock next week's priorities.",
      priority: "low",
    });
  }

  return {
    pendingDecisions: pendingDecisions.slice(0, 8),
    recentDecisions: recentDecisions.slice(0, 8),
    unresolvedQuestions: unresolvedQuestions.slice(0, 6),
    upcomingMeetings,
    blockers: blockers.slice(0, 8),
    strategicRecommendations: strategicRecommendations.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// Deterministic Grounded Fallback for "What Would the Legends Do?"
// ---------------------------------------------------------------------------

export function buildGroundedLegendsAdvice(params: {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  userIdentity: string;
  modelUsed?: string;
}): LegendsAdviceResponse {
  const { tasks, meetings, commitments, today } = params;
  const romanData = computeTribalChiefCommandData({
    tasks,
    meetings,
    commitments,
    today,
  });
  const viratData = computeChaseScoreboardData({ tasks, today });
  const dhoniData = computeCaptainsStrategyData({
    tasks,
    meetings,
    commitments,
    today,
  });

  // 1. Roman — Tribal Chief perspective
  let romanAdvice: string;
  let romanAction: string;
  const romanSignals: string[] = [];

  if (romanData.overdueTasks.length > 0) {
    const top = romanData.overdueTasks[0];
    romanAdvice = `Take immediate ownership of "${top.title}" — it passed its ${top.explicitDeadline} deadline. Closing this overdue commitment first restores command over your board.`;
    romanAction = `Close "${top.title}" before starting lower-priority work.`;
    romanSignals.push(`${romanData.overdueTasks.length} overdue task(s)`);
  } else if (romanData.overdueCommitments.length > 0) {
    const c = romanData.overdueCommitments[0];
    romanAdvice = `Your commitment "${c.commitment}" passed its ${c.expectedDeadline} target. Acknowledge it directly, deliver the update, and close the loop today.`;
    romanAction = `Fulfill or update "${c.commitment}".`;
    romanSignals.push(`${romanData.overdueCommitments.length} overdue commitment(s)`);
  } else if (romanData.headOfTableTask) {
    const top = romanData.headOfTableTask;
    romanAdvice = `"${top.title}" sits at the Head of the Table (${top.priority.toUpperCase()} priority${top.explicitDeadline ? `, due ${top.explicitDeadline}` : ""}). Own it first while your energy is sharpest.`;
    romanAction = `Complete "${top.title}" as your #1 non-negotiable.`;
    romanSignals.push(`Top priority: ${top.priority.toUpperCase()}`);
  } else {
    romanAdvice =
      "Your table is clear of open responsibilities right now. Protect that standard by logging any verbal commitments from your next meeting immediately.";
    romanAction = "Keep the board clean and review upcoming meetings.";
    romanSignals.push("0 open responsibilities");
  }
  if (romanData.pendingCommitments.length > 0) {
    romanSignals.push(`${romanData.pendingCommitments.length} pending commitment(s)`);
  }
  if (romanData.tasksBlockingOthers.length > 0) {
    romanSignals.push(`${romanData.tasksBlockingOthers.length} task(s) involving others`);
  }

  // 2. Virat — Chase Master perspective
  let viratAdvice: string;
  let viratAction: string;
  const viratSignals: string[] = [
    `${viratData.completedThisWeek} completed this week`,
    `${viratData.weeklyActiveDays}/7 active days`,
  ];
  if (viratData.currentStreakDays > 0) {
    viratSignals.push(`${viratData.currentStreakDays}-day streak`);
  }

  const remainingToday = Math.max(
    0,
    viratData.dailyGoalTotal - viratData.dailyGoalCompleted
  );
  if (remainingToday > 0) {
    viratAdvice = `You have ${viratData.dailyGoalCompleted} of ${viratData.dailyGoalTotal} daily targets done (${viratData.dailyGoalPercent}%). Stay locked in on finishing ${remainingToday === 1 ? "the final task" : `the remaining ${remainingToday} tasks`} today to keep your ${viratData.weeklyActiveDays}/7 weekly consistency climbing.`;
    viratAction = `Finish ${remainingToday} remaining task${remainingToday === 1 ? "" : "s"} scheduled for today.`;
  } else if (viratData.completedToday > 0) {
    viratAdvice = `Strong chase today — ${viratData.completedToday} task${viratData.completedToday === 1 ? "" : "s"} already closed with a ${viratData.onTimeRatePercent}% on-time rate. Lock in tomorrow's first two priorities now so your streak carries smoothly into the next day.`;
    viratAction = "Set tomorrow's top 2 measurable targets.";
  } else if (tasks.filter((t) => t.status !== "completed").length > 0) {
    viratAdvice = `No completions logged yet today — start with one quick win to put runs on the board. Consistent daily completions build momentum faster than sporadic sprints.`;
    viratAction = "Complete 1 focused task within the next 30 minutes.";
  } else {
    viratAdvice =
      "Your Match Card is clear. Keep your rhythm sharp by scheduling 2-3 clear, measurable goals for your next work session.";
    viratAction = "Define tomorrow's daily target list.";
  }

  // 3. Dhoni — Captain perspective
  let dhoniAdvice: string;
  let dhoniAction: string;
  const dhoniSignals: string[] = [];

  if (dhoniData.blockers.length > 0) {
    const topBlocker = dhoniData.blockers[0];
    dhoniAdvice = `Calm the noise and clear the highest-leverage bottleneck first: "${topBlocker.title}" (${topBlocker.impact} impact, from "${topBlocker.meetingTitle}"). Removing one blocker unlocks multiple downstream tasks.`;
    dhoniAction = `Unblock "${topBlocker.title}"${topBlocker.owner ? ` with ${topBlocker.owner}` : ""}.`;
    dhoniSignals.push(`${dhoniData.blockers.length} active blocker(s)`);
  } else if (dhoniData.pendingDecisions.length > 0) {
    const d = dhoniData.pendingDecisions[0];
    dhoniAdvice = `"${d.decision}" from "${d.meetingTitle}" is still awaiting approval. Finalizing this decision early prevents last-minute rush and gives everyone clarity.`;
    dhoniAction = `Finalize approval on "${d.decision}".`;
    dhoniSignals.push(`${dhoniData.pendingDecisions.length} pending decision(s)`);
  } else if (dhoniData.strategicRecommendations.length > 0) {
    const rec = dhoniData.strategicRecommendations[0];
    dhoniAdvice = `${rec.title}. ${rec.detail}`;
    dhoniAction = rec.title;
    dhoniSignals.push(`${meetings.length} meeting(s) analyzed`);
  } else {
    dhoniAdvice =
      "With zero active blockers or pending approvals, the smartest move is preparing calmly for your next meeting so decisions are crisp when the clock starts.";
    dhoniAction = "Review notes for your next upcoming meeting.";
    dhoniSignals.push("0 active blockers");
  }
  if (dhoniData.unresolvedQuestions.length > 0) {
    dhoniSignals.push(`${dhoniData.unresolvedQuestions.length} open question(s)`);
  }

  const perspectives: Record<LegendId, LegendPerspective> = {
    tribal_chief: {
      legendId: "tribal_chief",
      label: LEGEND_BY_ID.tribal_chief.label,
      inspirationTheme: LEGEND_BY_ID.tribal_chief.inspirationName,
      question: LEGEND_BY_ID.tribal_chief.adviceQuestion,
      advice: romanAdvice,
      actionFocus: romanAction,
      groundedSignals: romanSignals,
    },
    chase_master: {
      legendId: "chase_master",
      label: LEGEND_BY_ID.chase_master.label,
      inspirationTheme: LEGEND_BY_ID.chase_master.inspirationName,
      question: LEGEND_BY_ID.chase_master.adviceQuestion,
      advice: viratAdvice,
      actionFocus: viratAction,
      groundedSignals: viratSignals,
    },
    captain: {
      legendId: "captain",
      label: LEGEND_BY_ID.captain.label,
      inspirationTheme: LEGEND_BY_ID.captain.inspirationName,
      question: LEGEND_BY_ID.captain.adviceQuestion,
      advice: dhoniAdvice,
      actionFocus: dhoniAction,
      groundedSignals: dhoniSignals,
    },
  };

  return {
    generatedAt: new Date().toISOString(),
    modelUsed: params.modelUsed ?? "meetflow-grounded-engine-v1",
    isAiGenerated: false,
    disclaimer: LEGENDS_DISCLAIMER,
    perspectives,
  };
}
