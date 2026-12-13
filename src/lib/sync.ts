import { analyzeMeetingTranscript } from "@/lib/gemini";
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
  listDiagnostics: WisprListMeetingsDiagnostics | null;
  errors: Array<{ externalId: string; title: string; error: string }>;
}

/**
 * Runs an idempotent meeting sync pass against a WisprMeetingProvider.
 * - Only processes meetings that have ended AND have a transcript or summary ready.
 * - Prevents duplicate processing using `externalMeetingId` + `sourceProvider`.
 * - Explicitly requests full paginated transcripts when missing or partial.
 * - Analyzes newly available meetings via Gemini (with fallback) and saves tasks + commitments.
 */
export async function syncMeetingsFromProvider(params: {
  provider: WisprMeetingProvider;
  forceMockAi?: boolean;
}): Promise<MeetingSyncSummary> {
  const startedAt = new Date().toISOString();
  const settings = await getUserSettings();
  const today = getTodayDateString(new Date(), settings.timezone);

  const processedMeetings: MeetingRecord[] = [];
  const pendingTranscriptIds: string[] = [];
  const skippedDuplicateIds: string[] = [];
  const skippedActiveIds: string[] = [];
  const errors: Array<{ externalId: string; title: string; error: string }> = [];
  let listDiagnostics: WisprListMeetingsDiagnostics | null = null;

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

        const tasksToCreate: Omit<CreateTaskInput, "sourceMeetingId">[] = [
          ...aiResult.analysis.myActionItems.map((t) => ({
            ...t,
            category: "mine" as const,
            scheduledDate: today,
            confirmed: t.assignmentType === "explicit",
          })),
          ...aiResult.analysis.otherActionItems.map((t) => ({
            ...t,
            category: "other" as const,
            scheduledDate: today,
            confirmed: t.assignmentType === "explicit",
          })),
          ...aiResult.analysis.suggestedActions.map((t) => ({
            ...t,
            category: "suggested" as const,
            scheduledDate: today,
            confirmed: false, // Always require user confirmation for inferred/unclear/suggested
          })),
        ];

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
}): Promise<MeetingSyncSummary> {
  if (options?.useDemo) {
    return syncMeetingsFromProvider({
      provider: createDemoWisprProvider(),
      forceMockAi: options.forceMockAi,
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
