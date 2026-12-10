/**
 * Resolves explicit and relative deadline expressions strictly relative to `meetingDate`
 * (YYYY-MM-DD) — NEVER relative to the current wall-clock date.
 *
 * Returns `{ dueDate: null, raw: null }` when no explicit deadline is present.
 */

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function parseIsoUtc(isoDate: string): Date | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatIsoUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysUtc(base: Date, days: number): string {
  const copy = new Date(base.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return formatIsoUtc(copy);
}

export function getWeekdayName(isoDate: string): string {
  const parsed = parseIsoUtc(isoDate);
  if (!parsed) return "";
  return WEEKDAY_NAMES[parsed.getUTCDay()];
}

export interface ResolvedDeadline {
  dueDate: string | null;
  raw: string | null;
}

/**
 * Extracts and resolves an explicit or relative deadline from `text` using ONLY `meetingDate`.
 * Never uses the current system date and never invents a deadline if none is stated.
 */
export function resolveDeadlineFromMeetingDate(
  text: string,
  meetingDate: string
): ResolvedDeadline {
  const base = parseIsoUtc(meetingDate);
  if (!base || !text.trim()) {
    return { dueDate: null, raw: null };
  }

  // 1. Explicit ISO date: "by 2026-12-15", "before 2026-12-15", or standalone "2026-12-15"
  const prefixedIso = text.match(
    /\b(?:by|before|on|due(?:\s+on)?|until)\s+(\d{4}-\d{2}-\d{2})\b/i
  );
  if (prefixedIso && parseIsoUtc(prefixedIso[1])) {
    return { dueDate: prefixedIso[1], raw: prefixedIso[0] };
  }
  const standaloneIso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (standaloneIso && parseIsoUtc(standaloneIso[1])) {
    return { dueDate: standaloneIso[1], raw: standaloneIso[1] };
  }

  // 2. Explicit Month Day: "by Dec 15", "on January 20th", "Dec 15, 2026"
  const monthRegex =
    /\b(?:(?:by|before|on|due(?:\s+on)?|until)\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i;
  const monthMatch = text.match(monthRegex);
  if (monthMatch) {
    const monthNum = MONTHS[monthMatch[1].toLowerCase()];
    const dayNum = Number(monthMatch[2]);
    let year = monthMatch[3]
      ? Number(monthMatch[3])
      : base.getUTCFullYear();
    if (monthNum && dayNum >= 1 && dayNum <= 31) {
      // If year wasn't stated and the month/day is earlier in the calendar year than meetingDate
      // (e.g., meeting in Dec, deadline "by Jan 5"), roll year forward by 1.
      if (!monthMatch[3]) {
        const candidateThisYear = new Date(Date.UTC(year, monthNum - 1, dayNum));
        if (candidateThisYear.getTime() < base.getTime() - 30 * 86400000) {
          year += 1;
        }
      }
      const iso = `${year}-${String(monthNum).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      if (parseIsoUtc(iso)) {
        return { dueDate: iso, raw: monthMatch[0] };
      }
    }
  }

  // 3. Relative: "today" / "end of day" / "EOD" (with explicit deadline framing)
  const todayMatch = text.match(
    /\b(?:by|before|due)\s+(?:today|end of day|eod)\b/i
  );
  if (todayMatch) {
    return { dueDate: formatIsoUtc(base), raw: todayMatch[0] };
  }

  // 4. Relative: "tomorrow"
  const tomorrowMatch = text.match(
    /\b(?:(?:by|before|on|due)\s+)?tomorrow(?:\s+(?:morning|afternoon|evening|eod))?\b/i
  );
  if (tomorrowMatch) {
    return { dueDate: addDaysUtc(base, 1), raw: tomorrowMatch[0] };
  }

  // 5. Relative: "in N days"
  const inDaysMatch = text.match(/\b(?:in|within)\s+(\d{1,2})\s+days?\b/i);
  if (inDaysMatch) {
    const days = Number(inDaysMatch[1]);
    if (days >= 1 && days <= 60) {
      return { dueDate: addDaysUtc(base, days), raw: inDaysMatch[0] };
    }
  }

  // 6. Relative weekday: "next Monday", "by Friday", "this Thursday", "on Tuesday"
  const weekdayMatch = text.match(
    /\b(?:(by|before|on|due)\s+)?(next|this)?\s*(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b/i
  );
  if (weekdayMatch && (weekdayMatch[1] || weekdayMatch[2])) {
    const modifier = weekdayMatch[2]?.toLowerCase() ?? "";
    const targetDay = WEEKDAYS[weekdayMatch[3].toLowerCase()];
    const meetingDay = base.getUTCDay();

    if (targetDay !== undefined) {
      let delta = (targetDay - meetingDay + 7) % 7;
      if (modifier === "next") {
        // "next Monday" when meeting is Monday -> +7 days.
        // "next Monday" when meeting is Thursday -> upcoming Monday (+4 days).
        // "next Friday" when meeting is Thursday -> Friday of next week (+8 days) if target > meetingDay?
        // Standard business convention: if targetDay <= meetingDay, delta is already in next calendar week (or +7 if same day).
        // If targetDay > meetingDay and user specifically says "next Friday" on a Monday, it means next week (+7 + delta);
        // for "next Monday" on Thursday, targetDay (1) < meetingDay (4), so delta = 4 (next Monday!).
        if (delta === 0) {
          delta = 7;
        } else if (targetDay > meetingDay) {
          delta += 7;
        }
      } else if (delta === 0 && weekdayMatch[1]?.toLowerCase() === "before") {
        delta = 7;
      }

      return {
        dueDate: addDaysUtc(base, delta),
        raw: weekdayMatch[0].trim(),
      };
    }
  }

  // 7. No explicit deadline stated -> strictly null
  return { dueDate: null, raw: null };
}
