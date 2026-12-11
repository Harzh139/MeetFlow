import { addCalendarDays, isTaskOverdue } from "@/lib/rollover";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressLabel: string;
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
  "Starter",
  "Organizer",
  "Action Taker",
  "Execution Pro",
  "Flow Master",
  "Principal Operator",
];

/**
 * Computes lightweight XP & achievements strictly from real persisted workspace activity.
 * Never rewards idling, opening the app, or playing Arcade games.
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
  const completedCommitments = commitments.filter((c) => c.status === "completed");
  const processedMeetings = meetings.filter(
    (m) => (m.processingStatus ?? "processed") === "processed"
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
      title: "First Task Completed",
      description: "Complete your first tracked action item.",
      unlocked: completedTasks.length >= 1,
      progressLabel: `${Math.min(completedTasks.length, 1)}/1 task`,
      xpBonus: 50,
    },
    {
      id: "meeting_master",
      title: "Meeting Master",
      description: "Process 3 or more meetings into structured action items.",
      unlocked: processedMeetings.length >= 3,
      progressLabel: `${Math.min(processedMeetings.length, 3)}/3 meetings`,
      xpBonus: 75,
    },
    {
      id: "commitment_keeper",
      title: "Commitment Keeper",
      description: "Fulfill a tracked meeting commitment.",
      unlocked: completedCommitments.length >= 1,
      progressLabel: `${Math.min(completedCommitments.length, 1)}/1 commitment`,
      xpBonus: 75,
    },
    {
      id: "weekly_streak",
      title: "Weekly Streak",
      description: "Complete tasks on at least 3 distinct days this week.",
      unlocked: weeklyActiveDays >= 3,
      progressLabel: `${Math.min(weeklyActiveDays, 3)}/3 days`,
      xpBonus: 100,
    },
    {
      id: "focus_champion",
      title: "Focus Champion",
      description: "Complete 5+ tasks with zero overdue deadlines.",
      unlocked: completedTasks.length >= 5 && overdueTasks.length === 0,
      progressLabel:
        overdueTasks.length > 0
          ? `${overdueTasks.length} overdue`
          : `${Math.min(completedTasks.length, 5)}/5 tasks`,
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
