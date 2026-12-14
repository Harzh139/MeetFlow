import { addCalendarDays, isTaskOverdue } from "@/lib/rollover";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

export type ChampionshipEmblemVariant =
  | "tribal_chief"
  | "finisher"
  | "chase"
  | "captain"
  | "main_event"
  | "commitment"
  | "meeting"
  | "streak";

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  pillar: "Tribal Chief" | "The Chase" | "The Captain" | "The Main Event";
  emblem: ChampionshipEmblemVariant;
  unlockCriteria: string;
  unlocked: boolean;
  progressLabel: string;
  progressPercent: number;
  earnedDate: string | null;
  xpBonus: number;
}

export interface GamificationProfile {
  totalXp: number;
  level: number;
  levelTitle: string;
  xpInCurrentLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
  weeklyActiveDays: number;
  achievements: AchievementBadge[];
}

const LEVEL_TITLES = [
  "Contender",
  "Rising Captain",
  "Match Winner",
  "Head of the Table",
  "Season Champion",
  "Undisputed Legend",
];

function earliestDate(dates: Array<string | null | undefined>, count: number): string | null {
  const valid = dates
    .filter((d): d is string => Boolean(d))
    .map((d) => d.slice(0, 10))
    .sort();
  return valid.length >= count ? valid[count - 1] : null;
}

/**
 * Computes XP & Championship Collection strictly from real persisted workspace activity.
 * Never rewards idling, opening the app, or arbitrary clicks.
 */
export function computeGamificationProfile(params: {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
}): GamificationProfile {
  const { tasks, meetings, commitments, today } = params;
  const weekStart = addCalendarDays(today, -6);

  const completedTasks = tasks.filter((t) => t.status === "completed");
  const completedHighUrgent = completedTasks.filter(
    (t) => t.priority === "urgent" || t.priority === "high"
  );
  const onTimeCompleted = completedTasks.filter((t) => {
    if (!t.explicitDeadline) return true;
    const doneDay = (t.completedAt ?? t.updatedAt).slice(0, 10);
    return doneDay <= t.explicitDeadline;
  });
  const completedCommitments = commitments.filter(
    (c) => c.status === "completed"
  );
  const processedMeetings = meetings.filter(
    (m) => (m.processingStatus ?? "processed") === "processed"
  );
  const totalDecisions = processedMeetings.reduce(
    (sum, m) => sum + (m.analysis?.decisions?.length ?? 0),
    0
  );
  const overdueTasks = tasks.filter((t) => isTaskOverdue(t, today));

  // Count distinct days with at least one completed task in the last 7 days
  const activeCompletionDays = new Set<string>();
  for (const task of completedTasks) {
    const day = task.completedAt?.slice(0, 10);
    if (day && day >= weekStart && day <= today) {
      activeCompletionDays.add(day);
    }
  }
  const weeklyActiveDays = activeCompletionDays.size;

  const achievements: AchievementBadge[] = [
    {
      id: "first_task",
      title: "Opening Bell",
      description: "Complete your first tracked action item on the Match Card.",
      pillar: "The Main Event",
      emblem: "finisher",
      unlockCriteria: "Complete 1 tracked task",
      unlocked: completedTasks.length >= 1,
      progressLabel: `${Math.min(completedTasks.length, 1)}/1 task`,
      progressPercent: Math.min(100, completedTasks.length * 100),
      earnedDate: earliestDate(
        completedTasks.map((t) => t.completedAt ?? t.updatedAt),
        1
      ),
      xpBonus: 50,
    },
    {
      id: "tribal_chief",
      title: "The Tribal Chief",
      description:
        "Demonstrate sustained ownership by fulfilling 3+ Player Contracts.",
      pillar: "Tribal Chief",
      emblem: "tribal_chief",
      unlockCriteria: "Fulfill 3 tracked commitments",
      unlocked: completedCommitments.length >= 3,
      progressLabel: `${Math.min(completedCommitments.length, 3)}/3 contracts`,
      progressPercent: Math.min(
        100,
        Math.round((completedCommitments.length / 3) * 100)
      ),
      earnedDate: earliestDate(
        completedCommitments.map((c) => c.completedAt ?? c.updatedAt),
        3
      ),
      xpBonus: 120,
    },
    {
      id: "the_finisher",
      title: "Deadline Finisher",
      description:
        "Close 3 or more high-priority or urgent Main Event tasks.",
      pillar: "The Main Event",
      emblem: "main_event",
      unlockCriteria: "Complete 3 high or urgent tasks",
      unlocked: completedHighUrgent.length >= 3,
      progressLabel: `${Math.min(completedHighUrgent.length, 3)}/3 main events`,
      progressPercent: Math.min(
        100,
        Math.round((completedHighUrgent.length / 3) * 100)
      ),
      earnedDate: earliestDate(
        completedHighUrgent.map((t) => t.completedAt ?? t.updatedAt),
        3
      ),
      xpBonus: 110,
    },
    {
      id: "the_chase_champion",
      title: "Consistency Champion",
      description:
        "Maintain sustainable momentum across 5+ on-time completed tasks.",
      pillar: "The Chase",
      emblem: "chase",
      unlockCriteria: "Complete 5 tasks on or before deadline",
      unlocked: onTimeCompleted.length >= 5,
      progressLabel: `${Math.min(onTimeCompleted.length, 5)}/5 on-time`,
      progressPercent: Math.min(
        100,
        Math.round((onTimeCompleted.length / 5) * 100)
      ),
      earnedDate: earliestDate(
        onTimeCompleted.map((t) => t.completedAt ?? t.updatedAt),
        5
      ),
      xpBonus: 100,
    },
    {
      id: "the_captain",
      title: "The Captain",
      description:
        "Lead with clarity by capturing 5+ Captain's Call decisions across Team Huddles.",
      pillar: "The Captain",
      emblem: "captain",
      unlockCriteria: "Record 5 decisions in processed meetings",
      unlocked: totalDecisions >= 5,
      progressLabel: `${Math.min(totalDecisions, 5)}/5 decisions`,
      progressPercent: Math.min(100, Math.round((totalDecisions / 5) * 100)),
      earnedDate:
        totalDecisions >= 5
          ? earliestDate(
              processedMeetings.map((m) => m.meetingDate),
              1
            )
          : null,
      xpBonus: 95,
    },
    {
      id: "meeting_master",
      title: "Meeting Master",
      description:
        "Process 3 or more Team Huddles into structured decisions and action items.",
      pillar: "The Captain",
      emblem: "meeting",
      unlockCriteria: "Process 3 meetings",
      unlocked: processedMeetings.length >= 3,
      progressLabel: `${Math.min(processedMeetings.length, 3)}/3 huddles`,
      progressPercent: Math.min(
        100,
        Math.round((processedMeetings.length / 3) * 100)
      ),
      earnedDate: earliestDate(
        processedMeetings.map((m) => m.meetingDate),
        3
      ),
      xpBonus: 75,
    },
    {
      id: "commitment_keeper",
      title: "Commitment Keeper",
      description: "Honor and fulfill your first tracked Player Contract.",
      pillar: "Tribal Chief",
      emblem: "commitment",
      unlockCriteria: "Fulfill 1 commitment",
      unlocked: completedCommitments.length >= 1,
      progressLabel: `${Math.min(completedCommitments.length, 1)}/1 contract`,
      progressPercent: Math.min(100, completedCommitments.length * 100),
      earnedDate: earliestDate(
        completedCommitments.map((c) => c.completedAt ?? c.updatedAt),
        1
      ),
      xpBonus: 75,
    },
    {
      id: "weekly_streak",
      title: "Season Performer",
      description:
        "Complete tasks on at least 3 distinct days this week without burnout.",
      pillar: "The Chase",
      emblem: "streak",
      unlockCriteria: "3 active completion days in 7 days",
      unlocked: weeklyActiveDays >= 3,
      progressLabel: `${Math.min(weeklyActiveDays, 3)}/3 days`,
      progressPercent: Math.min(100, Math.round((weeklyActiveDays / 3) * 100)),
      earnedDate: weeklyActiveDays >= 3 ? today : null,
      xpBonus: 100,
    },
    {
      id: "focus_champion",
      title: "Main Event Champion",
      description:
        "Complete 5+ tasks with zero overdue explicit deadlines on your card.",
      pillar: "The Main Event",
      emblem: "main_event",
      unlockCriteria: "5+ completed tasks & 0 overdue deadlines",
      unlocked: completedTasks.length >= 5 && overdueTasks.length === 0,
      progressLabel:
        overdueTasks.length > 0
          ? `${overdueTasks.length} overdue`
          : `${Math.min(completedTasks.length, 5)}/5 tasks`,
      progressPercent:
        overdueTasks.length > 0
          ? Math.min(80, Math.round((completedTasks.length / 5) * 80))
          : Math.min(100, Math.round((completedTasks.length / 5) * 100)),
      earnedDate:
        completedTasks.length >= 5 && overdueTasks.length === 0
          ? earliestDate(
              completedTasks.map((t) => t.completedAt ?? t.updatedAt),
              5
            )
          : null,
      xpBonus: 120,
    },
  ];

  const baseXp =
    completedTasks.length * 25 +
    completedCommitments.length * 40 +
    processedMeetings.length * 15 +
    weeklyActiveDays * 10;

  const achievementXp = achievements
    .filter((a) => a.unlocked)
    .reduce((sum, a) => sum + a.xpBonus, 0);

  const totalXp = baseXp + achievementXp;
  const xpPerLevel = 200;
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const xpInCurrentLevel = totalXp % xpPerLevel;
  const progressPercent = Math.min(
    100,
    Math.round((xpInCurrentLevel / xpPerLevel) * 100)
  );
  const levelTitle =
    LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)];

  return {
    totalXp,
    level,
    levelTitle,
    xpInCurrentLevel,
    xpForNextLevel: xpPerLevel,
    progressPercent,
    weeklyActiveDays,
    achievements,
  };
}
