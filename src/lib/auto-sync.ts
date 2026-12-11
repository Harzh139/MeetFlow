import { getUserSettings, getWisprTokens } from "@/lib/storage";
import { runWisprMeetingSync, type MeetingSyncSummary } from "@/lib/sync";

const CHECK_TICK_MS = 60 * 1000; // Check every 60s whether syncIntervalMinutes has elapsed

interface AutoSyncResult {
  ran: boolean;
  reason: string;
  summary?: MeetingSyncSummary;
}

/**
 * Checks whether an automatic Wispr Flow sync is due based on connection status,
 * `settings.syncEnabled`, and `settings.syncIntervalMinutes`, and runs it if due.
 */
export async function runAutoSyncIfDue(options?: {
  force?: boolean;
}): Promise<AutoSyncResult> {
  const tokens = await getWisprTokens();
  if (!tokens) {
    return { ran: false, reason: "wispr_not_connected" };
  }

  const settings = await getUserSettings();
  if (!options?.force && !settings.syncEnabled) {
    return { ran: false, reason: "sync_disabled" };
  }

  const intervalMs = Math.max(5, settings.syncIntervalMinutes || 15) * 60 * 1000;
  if (!options?.force && tokens.lastSyncAt) {
    const lastMs = Date.parse(tokens.lastSyncAt);
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < intervalMs) {
      return { ran: false, reason: "interval_not_elapsed" };
    }
  }

  const summary = await runWisprMeetingSync({ useDemo: false });
  return { ran: true, reason: "synced", summary };
}

declare global {
  var __meetflowAutoSyncTimer: ReturnType<typeof setInterval> | undefined;
}

/**
 * Starts a singleton server-side background scheduler in long-lived Node runtimes
 * (local `next dev` / `next start` / self-hosted servers). Safe against Next.js HMR.
 */
export function startBackgroundAutoSync(): void {
  if (
    process.env.VITEST ||
    process.env.NODE_ENV === "test" ||
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    return;
  }

  if (globalThis.__meetflowAutoSyncTimer) {
    return;
  }

  // Run an initial check shortly after server boot, then every minute
  const initialTimer = setTimeout(() => {
    void runAutoSyncIfDue().catch((err) => {
      console.error("[MeetFlow AutoSync] Initial sync check failed:", err);
    });
  }, 15_000);
  if (typeof initialTimer.unref === "function") {
    initialTimer.unref();
  }

  const interval = setInterval(() => {
    void runAutoSyncIfDue().catch((err) => {
      console.error("[MeetFlow AutoSync] Scheduled sync check failed:", err);
    });
  }, CHECK_TICK_MS);
  if (typeof interval.unref === "function") {
    interval.unref();
  }

  globalThis.__meetflowAutoSyncTimer = interval;
}
