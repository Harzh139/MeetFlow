import type { TaskRecord } from "@/types/meetflow";

/**
 * Returns today's date as YYYY-MM-DD in local server timezone.
 */
export function getTodayDateString(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const day = String(referenceDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Determines whether a task is overdue relative to `today` (YYYY-MM-DD).
 * A task is overdue if it is not completed AND has an explicit deadline strictly before `today`.
 */
export function isTaskOverdue(
  task: Pick<TaskRecord, "status" | "explicitDeadline">,
  today: string = getTodayDateString()
): boolean {
  if (task.status === "completed") return false;
  if (!task.explicitDeadline) return false;
  return task.explicitDeadline < today;
}

/**
 * Checks whether an unfinished task is eligible for daily rollover onto `targetDate`.
 * Only unfinished tasks whose `scheduledDate` is earlier than `targetDate` roll forward.
 */
export function isEligibleForRollover(
  task: Pick<TaskRecord, "status" | "scheduledDate">,
  targetDate: string = getTodayDateString()
): boolean {
  if (task.status === "completed") return false;
  return task.scheduledDate < targetDate;
}

export interface RolloverResult {
  updatedTasks: TaskRecord[];
  rolledTaskIds: string[];
  targetDate: string;
}

/**
 * Performs daily rollover of unfinished tasks onto `targetDate` (defaults to today).
 *
 * Critical guarantees:
 * 1. Unfinished tasks scheduled before `targetDate` move their `scheduledDate` to `targetDate`.
 * 2. `explicitDeadline` and `explicitDeadlineRaw` are STRICTLY PRESERVED untouched.
 * 3. `carryForwardCount` increments by 1 per rollover event, and `rolloverHistory` records the transition.
 * 4. Completed tasks are never rolled over.
 */
export function applyDailyRollover(
  tasks: TaskRecord[],
  targetDate: string = getTodayDateString(),
  nowIso: string = new Date().toISOString()
): RolloverResult {
  const rolledTaskIds: string[] = [];

  const updatedTasks = tasks.map((task) => {
    if (!isEligibleForRollover(task, targetDate)) {
      return task;
    }

    rolledTaskIds.push(task.id);
    const previousScheduledDate = task.scheduledDate;

    return {
      ...task,
      scheduledDate: targetDate,
      // Explicitly preserve deadlines untouched:
      explicitDeadline: task.explicitDeadline,
      explicitDeadlineRaw: task.explicitDeadlineRaw,
      carryForwardCount: task.carryForwardCount + 1,
      rolloverHistory: [
        ...task.rolloverHistory,
        {
          fromDate: previousScheduledDate,
          toDate: targetDate,
          rolledAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    };
  });

  return {
    updatedTasks,
    rolledTaskIds,
    targetDate,
  };
}
