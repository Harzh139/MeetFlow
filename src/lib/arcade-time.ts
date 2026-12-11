import type {
  ArcadeAllowanceStatus,
  ArcadeSessionRecord,
} from "@/types/meetflow";

export const ARCADE_MAX_SECONDS = 600; // 10 minutes
export const ARCADE_MAX_MS = ARCADE_MAX_SECONDS * 1000;
export const ARCADE_WINDOW_SECONDS = 2 * 60 * 60; // 2 hours
export const ARCADE_WINDOW_MS = ARCADE_WINDOW_SECONDS * 1000;

/**
 * If a browser crashes or closes abruptly without sending a pause/end request,
 * an unclosed session stops accumulating time at its last heartbeat once this
 * timeout elapses. That guarantees users are NEVER charged for idle/crashed time.
 */
export const ARCADE_STALE_HEARTBEAT_MS = 35_000;

export interface NormalizedInterval {
  startMs: number;
  endMs: number;
}

/**
 * Detects stale active sessions whose heartbeat expired and returns updated session copies.
 */
export function resolveStaleSessions(
  sessions: ArcadeSessionRecord[],
  nowMs: number
): { sessions: ArcadeSessionRecord[]; closedStaleIds: string[] } {
  const closedStaleIds: string[] = [];
  const next = sessions.map((s) => {
    if (s.endedAt !== null) return s;
    const hbMs = Date.parse(s.lastHeartbeatAt);
    const startMs = Date.parse(s.startedAt);
    const refMs = Number.isNaN(hbMs) ? startMs : hbMs;
    if (!Number.isNaN(refMs) && nowMs - refMs > ARCADE_STALE_HEARTBEAT_MS) {
      closedStaleIds.push(s.id);
      const safeEndMs = Math.max(startMs, refMs);
      return {
        ...s,
        endedAt: new Date(safeEndMs).toISOString(),
        endReason: "stale_timeout" as const,
      };
    }
    return s;
  });
  return { sessions: next, closedStaleIds };
}

/**
 * Merges overlapping or adjacent intervals so concurrent tabs or clock jitter
 * can NEVER double-count gameplay time.
 */
export function mergeIntervals(
  intervals: NormalizedInterval[]
): NormalizedInterval[] {
  const valid = intervals
    .filter((i) => i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length === 0) return [];

  const merged: NormalizedInterval[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.startMs <= prev.endMs) {
      prev.endMs = Math.max(prev.endMs, curr.endMs);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Computes exact rolling-window Arcade usage from server-authoritative timestamps.
 *
 * - Window is `[nowMs - 2 hours, nowMs]`.
 * - Active sessions contribute `[startedAt, nowMs]`.
 * - Overlapping intervals are merged so time is never double-counted.
 * - `nextAvailableInSeconds`: seconds until remaining time becomes > 0 (when exhausted).
 * - `nextMinuteInSeconds`: seconds until at least 60 additional seconds (or 60s total when exhausted)
 *   become available as the oldest gameplay intervals age out of the 2-hour rolling window.
 */
export function computeArcadeAllowance(
  sessions: ArcadeSessionRecord[],
  nowMs: number = Date.now()
): ArcadeAllowanceStatus {
  const windowStartMs = nowMs - ARCADE_WINDOW_MS;
  const { sessions: resolved } = resolveStaleSessions(sessions, nowMs);

  const rawIntervals: NormalizedInterval[] = [];
  let activeSession: ArcadeSessionRecord | null = null;

  for (const s of resolved) {
    const startMs = Date.parse(s.startedAt);
    if (Number.isNaN(startMs)) continue;

    let endMs: number;
    if (s.endedAt === null) {
      activeSession = s;
      endMs = nowMs;
    } else {
      endMs = Date.parse(s.endedAt);
      if (Number.isNaN(endMs)) continue;
    }

    const clampedStart = Math.max(startMs, windowStartMs);
    const clampedEnd = Math.min(endMs, nowMs);
    if (clampedEnd > clampedStart) {
      rawIntervals.push({ startMs: clampedStart, endMs: clampedEnd });
    }
  }

  const merged = mergeIntervals(rawIntervals);
  const usedMs = merged.reduce((sum, i) => sum + (i.endMs - i.startMs), 0);
  const cappedUsedMs = Math.min(ARCADE_MAX_MS, usedMs);
  const remainingMs = Math.max(0, ARCADE_MAX_MS - usedMs);

  const usedSeconds = Math.min(ARCADE_MAX_SECONDS, Math.floor(cappedUsedMs / 1000));
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const isExhausted = remainingMs <= 0;

  // Compute when the oldest consumed intervals age out of the 2-hour rolling window:
  // A point `p` inside an interval exits the rolling window at `p + ARCADE_WINDOW_MS`.
  let nextAvailableInSeconds: number | null = null;
  let nextMinuteInSeconds: number | null = null;

  if (merged.length > 0 && usedMs > 0) {
    // Time until the very first millisecond ages out (unlocks > 0s when exhausted)
    if (isExhausted) {
      // We need `excess + 1000ms` to age out so at least 1 full second is available
      const neededToUnlock1s = Math.max(1000, usedMs - ARCADE_MAX_MS + 1000);
      nextAvailableInSeconds = computeSecondsUntilAgingOut(
        merged,
        neededToUnlock1s,
        nowMs
      );
    }

    // Time until at least 60s of previously consumed time ages out
    // (if exhausted, time until 60 full seconds are available; if partially used, time until 60s recovers)
    const targetAgingMs = isExhausted
      ? Math.max(60_000, usedMs - ARCADE_MAX_MS + 60_000)
      : Math.min(60_000, usedMs);

    nextMinuteInSeconds = computeSecondsUntilAgingOut(
      merged,
      targetAgingMs,
      nowMs
    );
  }

  return {
    maxSeconds: ARCADE_MAX_SECONDS,
    windowSeconds: ARCADE_WINDOW_SECONDS,
    usedSeconds,
    remainingSeconds,
    isExhausted,
    nextAvailableInSeconds,
    nextMinuteInSeconds,
    activeSession,
    serverNow: new Date(nowMs).toISOString(),
  };
}

/**
 * Given sorted, non-overlapping intervals inside `[nowMs - WINDOW, nowMs]`,
 * calculates how many seconds from `nowMs` until `targetMs` of those intervals
 * have exited the rolling 2-hour window.
 */
function computeSecondsUntilAgingOut(
  mergedIntervals: NormalizedInterval[],
  targetMs: number,
  nowMs: number
): number | null {
  if (mergedIntervals.length === 0 || targetMs <= 0) return null;

  let accumulated = 0;
  for (const interval of mergedIntervals) {
    const duration = interval.endMs - interval.startMs;
    if (accumulated + duration >= targetMs) {
      const neededFromThis = targetMs - accumulated;
      const pointMs = interval.startMs + neededFromThis;
      const unlockAtMs = pointMs + ARCADE_WINDOW_MS;
      return Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));
    }
    accumulated += duration;
  }

  // Fallback: all intervals age out when the last one finishes exiting
  const last = mergedIntervals[mergedIntervals.length - 1];
  const unlockAtMs = last.endMs + ARCADE_WINDOW_MS;
  return Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));
}
