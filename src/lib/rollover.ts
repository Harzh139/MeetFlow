import type { TaskRecord } from "@/types/meetflow";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/**
 * Returns today's date as YYYY-MM-DD in the configured timezone (defaults to Asia/Kolkata).
 */
export function getTodayDateString(
  referenceDate: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(referenceDate);

    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fall back to UTC/local if an unsupported timezone string is passed.
  }

  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const day = String(referenceDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the current time as HH:MM (24-hour) in the given timezone.
 */
export function getCurrentTimeHHMM(
  referenceDate: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(referenceDate);

    const hour = parts.find((p) => p.type === "hour")?.value;
    const minute = parts.find((p) => p.type === "minute")?.value;
    if (hour && minute) {
      return `${hour}:${minute}`;
    }
  } catch {
    // Fallback
  }
  const h = String(referenceDate.getHours()).padStart(2, "0");
  const m = String(referenceDate.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/**
 * Adds `days` calendar days to an ISO YYYY-MM-DD date string.
 */
export function addCalendarDays(isoDate: string, days: number): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  date.setUTCDate(date.getUTCDate() + days);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns the next working day (Mon–Fri) strictly after `isoDate`.
 * Friday -> Monday (+3), Saturday -> Monday (+2), Sunday -> Monday (+1), Mon–Thu -> +1.
 */
export function getNextWorkingDay(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  const dow = date.getUTCDay();
  const delta = dow === 5 ? 3 : dow === 6 ? 2 : 1;
  return addCalendarDays(isoDate, delta);
}

/**
 * Ensures `isoDate` is a working day (Mon–Fri). If Saturday or Sunday, advances to Monday.
 */
export function ensureWorkingDay(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  const dow = date.getUTCDay();
  if (dow === 6) return addCalendarDays(isoDate, 2);
  if (dow === 0) return addCalendarDays(isoDate, 1);
  return isoDate;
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
 * - Completed tasks NEVER roll over.
 * - Tasks with `disableRollover: true` or `fixedDate: true` NEVER roll over.
 * - Only unfinished tasks whose `scheduledDate` is strictly earlier than `targetDate` roll forward.
 */
export function isEligibleForRollover(
  task: Pick<
    TaskRecord,
    "status" | "scheduledDate" | "disableRollover" | "fixedDate"
  >,
  targetDate: string = getTodayDateString()
): boolean {
  if (task.status === "completed") return false;
  if (task.disableRollover) return false;
  if (task.fixedDate) return false;
  return task.scheduledDate < targetDate;
}

export interface RolloverResult {
  updatedTasks: TaskRecord[];
  rolledTaskIds: string[];
  targetDate: string;
}

/**
 * Performs idempotent daily rollover of unfinished tasks onto `targetDate` (defaults to today).
 *
 * Critical guarantees:
 * 1. Unfinished eligible tasks scheduled before `targetDate` move their `scheduledDate` to `targetDate`
 *    (or the next working day if `ensureWorkingDayTarget` is true).
 * 2. `explicitDeadline`, `explicitDeadlineRaw`, and `createdAt` are STRICTLY PRESERVED untouched.
 * 3. `carryForwardCount` increments by 1 per rollover event, and `rolloverHistory` records the transition.
 * 4. Completed, `disableRollover`, and `fixedDate` tasks are never rolled over.
 * 5. Idempotent: repeated executions for the same `targetDate` never duplicate or re-roll tasks.
 */
export function applyDailyRollover(
  tasks: TaskRecord[],
  targetDate: string = getTodayDateString(),
  nowIso: string = new Date().toISOString(),
  options?: { ensureWorkingDayTarget?: boolean }
): RolloverResult {
  const effectiveTarget = options?.ensureWorkingDayTarget
    ? ensureWorkingDay(targetDate)
    : targetDate;

  const rolledTaskIds: string[] = [];

  const updatedTasks = tasks.map((task) => {
    if (!isEligibleForRollover(task, effectiveTarget)) {
      return task;
    }

    rolledTaskIds.push(task.id);
    const previousScheduledDate = task.scheduledDate;

    return {
      ...task,
      scheduledDate: effectiveTarget,
      // Explicitly preserve deadlines and creation date untouched:
      explicitDeadline: task.explicitDeadline,
      explicitDeadlineRaw: task.explicitDeadlineRaw,
      createdAt: task.createdAt,
      carryForwardCount: task.carryForwardCount + 1,
      rolloverHistory: [
        ...task.rolloverHistory,
        {
          fromDate: previousScheduledDate,
          toDate: effectiveTarget,
          rolledAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    };
  });

  return {
    updatedTasks,
    rolledTaskIds,
    targetDate: effectiveTarget,
  };
}
