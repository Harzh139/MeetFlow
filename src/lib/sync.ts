import { analyzeMeetingTranscript } from "@/lib/gemini";
import { isOwnerMatchingUser } from "@/lib/ownership";
import { getTodayDateString } from "@/lib/rollover";
import {
  findMeetingByExternalId,
  getUserSettings,
  getWisprTokens,
  recordSyncHistory,
  saveMeetingWithTasks,
  saveWisprTokens,
  type CreateTaskInput,
} from "@/lib/storage";
import {
  createDemoWisprProvider,
  decryptToken,
  refreshWisprTokensIfNeeded,
  WisprFlowMcpClient,
  type WisprListMeetingsDiagnostics,
  type WisprMeetingProvider,
} from "@/lib/wispr-mcp";
import type { MeetingRecord, SyncHistoryRecord } from "@/types/meetflow";

export interface MeetingSyncSummary {
  syncRecord: SyncHistoryRecord;
  processedMeetings: MeetingRecord[];
  pendingTranscriptIds: string[];
  skippedDuplicateIds: string[];
  skippedActiveIds: string[];
  remainingUnprocessedCount: number;
  listDiagnostics: WisprListMeetingsDiagnostics | null;
  errors: Array<{ externalId: string; title: string; error: string }>;
}

/**
 * Runs an idempotent meeting sync pass against a WisprMeetingProvider.
 * - Only processes meetings that have ended AND have a transcript or summary ready.
 * - Prevents duplicate processing using `externalMeetingId` + `sourceProvider`.
 * - Explicitly requests full paginated transcripts when missing or partial.
 * - Analyzes newly available meetings via Gemini (with fallback) and saves tasks + commitments.
 * - Supports `maxMeetingsToProcess` and `timeBudgetMs` so serverless invocations never time out.
 */
export async function syncMeetingsFromProvider(params: {
  provider: WisprMeetingProvider;
  forceMockAi?: boolean;
  maxMeetingsToProcess?: number;
  timeBudgetMs?: number;
}): Promise<MeetingSyncSummary> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const settings = await getUserSettings();
  const today = getTodayDateString(new Date(), settings.timezone);

  const processedMeetings: MeetingRecord[] = [];
  const pendingTranscriptIds: string[] = [];
  const skippedDuplicateIds: string[] = [];
  const skippedActiveIds: string[] = [];
  const errors: Array<{ externalId: string; title: string; error: string }> = [];
  let listDiagnostics: WisprListMeetingsDiagnostics | null = null;
  let remainingUnprocessedCount = 0;

  let meetingsChecked = 0;
  let tasksCreated = 0;
  let commitmentsCreated = 0;
  let topLevelError: string | null = null;

  try {
    let remoteMeetings;
    if (params.provider.listRecentMeetingsWithDiagnostics) {
      const diag = await params.provider.listRecentMeetingsWithDiagnostics({
        limit: 25,
      });
      remoteMeetings = diag.meetings;
      listDiagnostics = {
        toolName: diag.toolName,
        toolParams: diag.toolParams,
        requiredParams: diag.requiredParams,
        attempts: diag.attempts,
      };
    } else {
      remoteMeetings = await params.provider.listRecentMeetings({ limit: 25 });
    }
    meetingsChecked = remoteMeetings.length;

    let attemptedThisRun = 0;
    for (const remote of remoteMeetings) {
      // 1. Only process meetings that have ended
      if (!remote.hasEnded) {
        skippedActiveIds.push(remote.externalId);
        continue;
      }

      // 2. Prevent duplicate processing
      const existing = await findMeetingByExternalId(
        remote.externalId,
        "wispr_flow"
      );
      if (existing && existing.processingStatus === "processed") {
        skippedDuplicateIds.push(remote.externalId);
        continue;
      }

      // 2b. Respect batch size & time budget so serverless requests never time out.
      // Always allow at least 1 meeting per run so sync makes forward progress.
      const hitBatchLimit =
        typeof params.maxMeetingsToProcess === "number" &&
        params.maxMeetingsToProcess > 0 &&
        attemptedThisRun >= params.maxMeetingsToProcess;
      const hitTimeBudget =
        attemptedThisRun > 0 &&
        typeof params.timeBudgetMs === "number" &&
        params.timeBudgetMs > 0 &&
        Date.now() - startedMs >= params.timeBudgetMs;
      if (hitBatchLimit || hitTimeBudget) {
        remainingUnprocessedCount++;
        continue;
      }
      attemptedThisRun++;

      // 3. Always fetch full transcript via get_meeting when not already inlined or truncated.
      // Wispr Flow's search_meetings returns lightweight metadata without the transcript inline.
      try {
        let fullTranscript = remote.transcript;
        let summary = remote.summary;
        let notes = remote.notes;
        let attendees = remote.attendees;
        let pagesFetched = fullTranscript ? 1 : 0;

        if (!fullTranscript || remote.hasMoreTranscript) {
          const fetched = await params.provider.getFullTranscript(remote.externalId);
          if (fetched.transcript) fullTranscript = fetched.transcript;
          if (fetched.summary && !summary) summary = fetched.summary;
          if (fetched.notes && !notes) notes = fetched.notes;
          if (fetched.attendees.length > 0 && attendees.length === 0) {
            attendees = fetched.attendees;
          }
          pagesFetched = Math.max(pagesFetched, fetched.pagesFetched);
        }

        const analyzableText = [
          fullTranscript,
          !fullTranscript && summary ? `Summary:\n${summary}` : null,
          !fullTranscript && notes ? `Notes:\n${notes}` : null,
        ]
          .filter((part): part is string => Boolean(part && part.trim().length > 0))
          .join("\n\n")
          .trim();

        if (analyzableText.length < 30) {
          pendingTranscriptIds.push(remote.externalId);
          continue;
        }

        // 4. Analyze through Gemini (primary -> fallback) and persist
        const aiResult = await analyzeMeetingTranscript({
          meetingTitle: remote.title,
          meetingDate: remote.meetingDate,
          userIdentity: settings.userIdentity,
          participants: attendees,
          transcript: analyzableText,
          forceMock: params.forceMockAi,
          primaryModel: settings.primaryModel,
          fallbackModel: settings.fallbackModel || null,
        });

        // Only create tasks explicitly assigned to the user (settings.userIdentity).
        // Team tasks (otherActionItems) and unconfirmed suggestions remain on meeting.analysis
        // for reference without cluttering the user's personal task list.
        const tasksToCreate: Omit<CreateTaskInput, "sourceMeetingId">[] =
          aiResult.analysis.myActionItems
            .filter(
              (t) =>
                !t.assignedPerson ||
                isOwnerMatchingUser(t.assignedPerson, settings.userIdentity)
            )
            .map((t) => ({
              ...t,
              assignedPerson: t.assignedPerson?.trim() || settings.userIdentity,
              category: "mine" as const,
              scheduledDate: today,
              confirmed: t.assignmentType === "explicit",
            }));

        const saved = await saveMeetingWithTasks({
          meeting: {
            title: remote.title,
            meetingDate: remote.meetingDate,
            participants: attendees,
            userIdentity: settings.userIdentity,
            transcript: analyzableText,
            analysis: aiResult.analysis,
            modelUsed: aiResult.modelUsed,
            isMock: aiResult.isMock,
            externalMeetingId: remote.externalId,
            sourceProvider: "wispr_flow",
            processingStatus: "processed",
            meetingEndedAt: remote.endedAt,
          },
          tasks: tasksToCreate,
          pagesFetched,
        });

        processedMeetings.push(saved.meeting);
        tasksCreated += saved.createdTasks.length;
        commitmentsCreated += saved.createdCommitments.length;
      } catch (err) {
        errors.push({
          externalId: remote.externalId,
          title: remote.title,
          error: err instanceof Error ? err.message : "Analysis failed",
        });
      }
    }
  } catch (err) {
    topLevelError =
      err instanceof Error ? err.message : "Failed to synchronize meetings.";
  }

  const completedAt = new Date().toISOString();
  const status: SyncHistoryRecord["status"] = topLevelError
    ? "failed"
    : errors.length > 0
      ? "partial"
      : "success";

  const syncRecord = await recordSyncHistory({
    provider: params.provider.providerName,
    status,
    startedAt,
    completedAt,
    meetingsChecked,
    meetingsProcessed: processedMeetings.length,
    meetingsPendingTranscript: pendingTranscriptIds.length,
    meetingsSkippedDuplicate: skippedDuplicateIds.length,
    tasksCreated,
    commitmentsCreated,
    errorMessage:
      topLevelError ??
      (errors.length > 0
        ? errors.map((e) => `${e.title}: ${e.error}`).join("; ")
        : null),
  });

  return {
    syncRecord,
    processedMeetings,
    pendingTranscriptIds,
    skippedDuplicateIds,
    skippedActiveIds,
    remainingUnprocessedCount,
    listDiagnostics,
    errors,
  };
}

let syncInFlight: Promise<MeetingSyncSummary> | null = null;

/**
 * Convenience entry point for API routes and background schedulers:
 * uses the connected Wispr Flow OAuth MCP client (or demo fixtures when explicitly
 * requested), and coalesces overlapping sync calls so concurrent triggers never race.
 */
export async function runWisprMeetingSync(options?: {
  useDemo?: boolean;
  forceMockAi?: boolean;
  maxMeetingsToProcess?: number;
  timeBudgetMs?: number;
}): Promise<MeetingSyncSummary> {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const maxMeetingsToProcess =
    options?.maxMeetingsToProcess ?? (isServerless ? 2 : 5);
  const timeBudgetMs =
    options?.timeBudgetMs ?? (isServerless ? 20_000 : 60_000);

  if (options?.useDemo) {
    return syncMeetingsFromProvider({
      provider: createDemoWisprProvider(),
      forceMockAi: options.forceMockAi,
      maxMeetingsToProcess,
      timeBudgetMs,
    });
  }

  if (syncInFlight) {
    return syncInFlight;
  }

  const run = (async (): Promise<MeetingSyncSummary> => {
    const stored = await getWisprTokens();
    if (!stored) {
      throw new Error(
        "Wispr Flow is not connected. Connect your Wispr Flow account in Settings first."
      );
    }

    const { tokens } = await refreshWisprTokensIfNeeded(stored);
    const accessToken = decryptToken(tokens.accessTokenEncrypted);
    const client = new WisprFlowMcpClient(accessToken);

    const summary = await syncMeetingsFromProvider({
      provider: client,
      forceMockAi: options?.forceMockAi,
      maxMeetingsToProcess,
      timeBudgetMs,
    });

    await saveWisprTokens({
      ...tokens,
      lastSyncAt: summary.syncRecord.completedAt,
      lastError: summary.syncRecord.errorMessage,
    });

    return summary;
  })();

  syncInFlight = run;
  try {
    return await run;
  } finally {
    syncInFlight = null;
  }
}
