import { describe, expect, it } from "vitest";
import {
  analyzeMeetingTranscript,
  analyzeWithFallback,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  type GenerateFn,
} from "@/lib/gemini";
import { resolveDeadlineFromMeetingDate } from "@/lib/deadlines";
import { findDuplicateTask } from "@/lib/dedup";
import {
  applyDailyRollover,
  ensureWorkingDay,
  getNextWorkingDay,
  getTodayDateString,
  isEligibleForRollover,
} from "@/lib/rollover";
import {
  assertReadOnlyTool,
  buildGetMeetingArgs,
  buildWisprAuthorizationRequest,
  clampLimitToSchema,
  createDemoWisprProvider,
  decryptToken,
  encryptToken,
  exchangeWisprAuthorizationCode,
  extractMeetingsFromPayload,
  extractStartCharOffset,
  normalizeRemoteMeeting,
  parseTranscriptPage,
  parseWwwAuthenticateHeader,
  refreshWisprTokensIfNeeded,
  stripTruncationMarker,
  type WisprMeetingProvider,
} from "@/lib/wispr-mcp";
import { queryMeetingMemory, retrieveRelevantMemory } from "@/lib/memory";
import { computeWeeklyInsights, generateWeeklyAiReview } from "@/lib/insights";
import { isMyTask, isOwnerMatchingUser } from "@/lib/ownership";
import { syncMeetingsFromProvider } from "@/lib/sync";
import {
  deleteCommitmentById,
  deleteMeetingById,
  deleteTaskById,
  listCommitments,
  listTasks,
} from "@/lib/storage";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: overrides.id ?? "task-1",
    title: overrides.title ?? "Prepare Permissions Lab rollout checklist",
    description: overrides.description ?? "Finalize checklist before Friday.",
    assignedPerson:
      overrides.assignedPerson !== undefined ? overrides.assignedPerson : "Harsh",
    assignmentType: overrides.assignmentType ?? "explicit",
    involvedPeople: overrides.involvedPeople ?? [],
    category: overrides.category ?? "mine",
    assignmentConfidence: overrides.assignmentConfidence ?? "high",
    priority: overrides.priority ?? "high",
    explicitDeadline:
      overrides.explicitDeadline !== undefined ? overrides.explicitDeadline : null,
    explicitDeadlineRaw: overrides.explicitDeadlineRaw ?? null,
    scheduledDate: overrides.scheduledDate ?? "2026-12-09",
    sourceMeetingId:
      overrides.sourceMeetingId !== undefined ? overrides.sourceMeetingId : "m-1",
    sourceMeeting: overrides.sourceMeeting ?? "Permissions Lab Sync",
    supportingContext:
      overrides.supportingContext ?? "Harsh: I will finish this tomorrow.",
    notes: overrides.notes ?? "",
    disableRollover: overrides.disableRollover ?? false,
    fixedDate: overrides.fixedDate ?? false,
    status: overrides.status ?? "pending",
    carryForwardCount: overrides.carryForwardCount ?? 0,
    rolloverHistory: overrides.rolloverHistory ?? [],
    confirmed: overrides.confirmed ?? true,
    fingerprint: overrides.fingerprint ?? "permissions-lab-checklist::harsh",
    createdAt: overrides.createdAt ?? "2026-12-09T05:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-09T05:00:00.000Z",
    completedAt: overrides.completedAt ?? null,
  };
}

describe("MeetFlow Full Platform Test Suite", () => {
  it("1 & 2. Uses gemini-3.8-flash primary and gemini-3.7-flash fallback defaults, producing validated structured analysis", async () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.8-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.7-flash");

    const res = await analyzeMeetingTranscript({
      meetingTitle: "Permissions Lab & School News Sync",
      meetingDate: "2026-12-09",
      userIdentity: "Harsh",
      participants: ["Harsh", "Chandan", "Ananya"],
      transcript: [
        "Harsh: Let's review Permissions Lab and School News.",
        "Ananya: We decided to enforce least-privilege presets by default in Permissions Lab.",
        "Harsh: I will share the updated prompt by Friday.",
        "Chandan: I will finish the School News caching endpoint tomorrow.",
        "Ananya: Blocker: staging TLS certificate expired.",
        "Harsh: Maybe someone should draft a migration note later.",
      ].join("\n"),
      forceMock: true,
    });

    expect(res.analysis.executiveSummary.length).toBeGreaterThan(20);
    expect(res.analysis.meetingObjective?.length).toBeGreaterThan(5);
    expect(res.analysis.decisions.length).toBeGreaterThanOrEqual(1);
    expect(res.analysis.blockers.length).toBeGreaterThanOrEqual(1);
    expect(res.analysis.myActionItems.length).toBeGreaterThanOrEqual(1);
    expect(res.analysis.otherActionItems.length).toBeGreaterThanOrEqual(1);
    expect(res.analysis.commitments?.length).toBeGreaterThanOrEqual(1);
  });

  it("3. Distinguishes explicit vs inferred/unassigned task ownership and never inflates confidence", async () => {
    const mockGenerate: GenerateFn = async () =>
      JSON.stringify({
        executiveSummary: "Team aligned on rollout.",
        meetingObjective: "Align on rollout.",
        followUpReport: "## Summary\nAligned.",
        discussionPoints: [],
        decisions: [],
        blockers: [],
        myActionItems: [
          {
            title: "Share updated prompt",
            description: "Share the updated prompt with the team.",
            assignedPerson: "Harsh",
            assignmentType: "explicit",
            assignmentConfidence: "high",
            involvedPeople: ["Chandan"],
            priority: "high",
            explicitDeadline: null,
            explicitDeadlineRaw: "by Friday",
            sourceMeeting: "Sync",
            supportingContext: "Harsh: I'll share the updated prompt by Friday with Chandan.",
            status: "pending",
          },
        ],
        otherActionItems: [],
        suggestedActions: [
          {
            title: "Draft migration guide",
            description: "Optional migration guide.",
            assignedPerson: "Ananya",
            assignmentType: "strongly_inferred",
            assignmentConfidence: "high", // should be downgraded by sanitizer!
            involvedPeople: ["Ananya", "Harsh"], // owner should be stripped from involvedPeople!
            priority: "low",
            explicitDeadline: null,
            explicitDeadlineRaw: null,
            sourceMeeting: "Sync",
            supportingContext: "Maybe Ananya can help with a migration guide.",
            status: "pending",
          },
        ],
        followUps: [],
        commitments: [
          {
            commitment: "Share updated prompt",
            owner: "Harsh",
            expectedDeadline: null,
            expectedDeadlineRaw: "by Friday",
            supportingContext: "Harsh: I'll share the updated prompt by Friday.",
            relatedTaskTitle: "Share updated prompt",
          },
          {
            commitment: "Maybe draft migration guide",
            owner: "Harsh",
            expectedDeadline: null,
            expectedDeadlineRaw: null,
            supportingContext: "Maybe we could possibly draft a guide if we want.",
            relatedTaskTitle: null,
          },
        ],
        unresolvedQuestions: [],
      });

    const result = await analyzeWithFallback(
      {
        meetingTitle: "Sync",
        meetingDate: "2026-12-09", // Wednesday
        userIdentity: "Harsh",
        participants: ["Harsh", "Chandan", "Ananya"],
        transcript: "Harsh: I'll share the updated prompt by Friday.",
      },
      mockGenerate,
      { sleep: async () => {}, random: () => 0.5 }
    );

    expect(result.analysis.myActionItems[0].assignmentType).toBe("explicit");
    expect(result.analysis.myActionItems[0].assignmentConfidence).toBe("high");
    expect(result.analysis.myActionItems[0].involvedPeople).toEqual(["Chandan"]);
    // Relative deadline resolved strictly from meetingDate 2026-12-09 (Wed) -> Fri 2026-12-11
    expect(result.analysis.myActionItems[0].explicitDeadline).toBe("2026-12-11");

    // Inferred task confidence downgraded from high -> medium; owner removed from involvedPeople
    expect(result.analysis.suggestedActions[0].assignmentConfidence).toBe("medium");
    expect(result.analysis.suggestedActions[0].involvedPeople).toEqual(["Harsh"]);

    // Hypothetical statement excluded from commitments!
    expect(result.analysis.commitments?.length).toBe(1);
    expect(result.analysis.commitments?.[0].expectedDeadline).toBe("2026-12-11");
  });

  it("4 & 5. Strictly preserves NULL when no deadline exists and resolves relative dates from meetingDate", () => {
    const missing = resolveDeadlineFromMeetingDate(
      "Harsh will review the telemetry dashboard soon",
      "2026-12-09"
    );
    expect(missing.dueDate).toBeNull();
    expect(missing.raw).toBeNull();

    // Wednesday 2026-12-09 -> tomorrow = Thursday 2026-12-10
    const tomorrow = resolveDeadlineFromMeetingDate(
      "I will finish this tomorrow",
      "2026-12-09"
    );
    expect(tomorrow.dueDate).toBe("2026-12-10");

    // Wednesday 2026-12-09 -> by Friday = 2026-12-11
    const friday = resolveDeadlineFromMeetingDate(
      "Share updated prompt by Friday",
      "2026-12-09"
    );
    expect(friday.dueDate).toBe("2026-12-11");

    // Timezone helper defaults cleanly to Asia/Kolkata
    const istDate = getTodayDateString(
      new Date("2026-12-09T20:00:00.000Z"), // 2026-12-10 01:30 IST!
      "Asia/Kolkata"
    );
    expect(istDate).toBe("2026-12-10");
  });

  it("6, 7 & 8. Daily rollover respects completed, disableRollover, fixedDate, working days, preserves due_date, and is idempotent", () => {
    const tasks: TaskRecord[] = [
      makeTask({
        id: "t-roll",
        scheduledDate: "2026-12-09",
        explicitDeadline: "2026-12-11",
        status: "pending",
      }),
      makeTask({
        id: "t-done",
        scheduledDate: "2026-12-09",
        status: "completed",
      }),
      makeTask({
        id: "t-disabled",
        scheduledDate: "2026-12-09",
        disableRollover: true,
      }),
      makeTask({
        id: "t-fixed",
        scheduledDate: "2026-12-09",
        fixedDate: true,
      }),
    ];

    expect(isEligibleForRollover(tasks[0], "2026-12-10")).toBe(true);
    expect(isEligibleForRollover(tasks[1], "2026-12-10")).toBe(false);
    expect(isEligibleForRollover(tasks[2], "2026-12-10")).toBe(false);
    expect(isEligibleForRollover(tasks[3], "2026-12-10")).toBe(false);

    // Next working day skips weekends (Friday 2026-12-11 -> Monday 2026-12-14)
    expect(getNextWorkingDay("2026-12-11")).toBe("2026-12-14");
    expect(ensureWorkingDay("2026-12-12")).toBe("2026-12-14"); // Saturday -> Monday

    const first = applyDailyRollover(tasks, "2026-12-10", "2026-12-10T03:30:00Z");
    expect(first.rolledTaskIds).toEqual(["t-roll"]);
    const rolled = first.updatedTasks.find((t) => t.id === "t-roll")!;
    expect(rolled.scheduledDate).toBe("2026-12-10");
    expect(rolled.explicitDeadline).toBe("2026-12-11"); // preserved!
    expect(rolled.createdAt).toBe("2026-12-09T05:00:00.000Z"); // preserved!
    expect(rolled.carryForwardCount).toBe(1);
    expect(rolled.rolloverHistory).toHaveLength(1);

    // Idempotent second run on same date
    const second = applyDailyRollover(
      first.updatedTasks,
      "2026-12-10",
      "2026-12-10T04:00:00Z"
    );
    expect(second.rolledTaskIds).toEqual([]);
    expect(
      second.updatedTasks.find((t) => t.id === "t-roll")!.carryForwardCount
    ).toBe(1);
  });

  it("9. Prevents duplicate active tasks across repeated imports", () => {
    const existing = [
      makeTask({
        id: "existing-1",
        title: "Finalize School News feed caching endpoint",
        assignedPerson: "Chandan",
      }),
    ];
    const dup = findDuplicateTask(
      {
        title: "Finalize School News feed caching endpoint",
        assignedPerson: "Chandan",
      },
      existing
    );
    expect(dup).not.toBeNull();
    expect(dup?.existingTaskId).toBe("existing-1");
  });

  it("10 & 11. Wispr Flow MCP OAuth flow, token encryption, read-only guard, and idempotent meeting sync", async () => {
    // Token encryption roundtrip
    const cipher = encryptToken("secret-oauth-access-token");
    expect(cipher).not.toContain("secret-oauth-access-token");
    expect(decryptToken(cipher)).toBe("secret-oauth-access-token");

    // Read-only enforcement blocks mutating MCP tools
    expect(() => assertReadOnlyTool("list_meetings")).not.toThrow();
    expect(() => assertReadOnlyTool("get_meeting_transcript")).not.toThrow();
    expect(() => assertReadOnlyTool("delete_meeting")).toThrow(/read-only/i);
    expect(() => assertReadOnlyTool("update_meeting_notes")).toThrow(/read-only/i);

    // Parse WWW-Authenticate challenge from live Wispr Flow MCP format
    const parsedChallenge = parseWwwAuthenticateHeader(
      'Bearer resource_metadata="https://api.wisprflow.ai/.well-known/oauth-protected-resource", scope="openid offline_access"'
    );
    expect(parsedChallenge.resourceMetadataUrl).toBe(
      "https://api.wisprflow.ai/.well-known/oauth-protected-resource"
    );
    expect(parsedChallenge.scope).toBe("openid offline_access");

    // OAuth discovery (401 challenge -> PRM -> Auth Server -> Registration) + PKCE + code exchange + refresh
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://api.wisprflow.ai/connect/mcp") {
        return new Response(JSON.stringify({ error: "invalid_token" }), {
          status: 401,
          headers: {
            "www-authenticate":
              'Bearer resource_metadata="https://api.wisprflow.ai/.well-known/oauth-protected-resource", scope="openid offline_access"',
          },
        });
      }
      if (url.includes("oauth-protected-resource")) {
        return new Response(
          JSON.stringify({
            resource: "https://api.wisprflow.ai/connect/mcp",
            authorization_servers: ["https://mcp-auth.wisprflow.com"],
            scopes_supported: ["openid", "offline_access"],
          }),
          { status: 200 }
        );
      }
      if (url.includes("oauth-authorization-server")) {
        return new Response(
          JSON.stringify({
            authorization_endpoint: "https://mcp-auth.wisprflow.com/oauth2/authorize",
            token_endpoint: "https://mcp-auth.wisprflow.com/oauth2/token",
            registration_endpoint: "https://mcp-auth.wisprflow.com/oauth2/register",
            revocation_endpoint: "https://mcp-auth.wisprflow.com/oauth2/revoke",
            code_challenge_methods_supported: ["S256"],
            scopes_supported: ["email", "offline_access", "openid", "profile"],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/register")) {
        return new Response(JSON.stringify({ client_id: "dyn-client-123" }), {
          status: 201,
        });
      }
      if (url.includes("/token")) {
        return new Response(
          JSON.stringify({
            access_token: "wispr-access-xyz",
            refresh_token: "wispr-refresh-abc",
            token_type: "Bearer",
            expires_in: 30, // near expiry to test refresh
            scope: "openid offline_access",
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    };

    const { authorizationUrl, pendingState } =
      await buildWisprAuthorizationRequest({
        redirectUri: "http://localhost:3000/api/wispr/callback",
        fetchImpl: mockFetch,
      });
    expect(authorizationUrl).toContain("https://mcp-auth.wisprflow.com/oauth2/authorize");
    expect(authorizationUrl).toContain("code_challenge_method=S256");
    expect(authorizationUrl).toContain("scope=openid+offline_access");

    const tokens = await exchangeWisprAuthorizationCode({
      code: "auth-code-1",
      pendingState,
      fetchImpl: mockFetch,
    });
    expect(decryptToken(tokens.accessTokenEncrypted)).toBe("wispr-access-xyz");

    const refreshed = await refreshWisprTokensIfNeeded(tokens, mockFetch);
    expect(refreshed.refreshed).toBe(true);

    // Sync service with custom unique external IDs (tests pending transcript + dedup)
    const uniqueId = `wispr-test-${Date.now()}`;
    const provider = createDemoWisprProvider([
      {
        externalId: uniqueId,
        title: "Automated Sync Test Meeting",
        meetingDate: "2026-12-09",
        startedAt: "2026-12-09T10:00:00+05:30",
        endedAt: "2026-12-09T10:30:00+05:30",
        hasEnded: true,
        attendees: ["Harsh", "Chandan"],
        summary: "Sync summary",
        notes: null,
        transcript:
          "Harsh: I will share the updated sync report by Friday.\nChandan: We decided to enable automated polling.",
        transcriptReady: true,
      },
      {
        externalId: `${uniqueId}-pending`,
        title: "Pending Transcript Meeting",
        meetingDate: "2026-12-10",
        startedAt: "2026-12-10T11:00:00+05:30",
        endedAt: "2026-12-10T11:30:00+05:30",
        hasEnded: true,
        attendees: ["Harsh"],
        summary: null,
        notes: null,
        transcript: null,
        transcriptReady: false,
      },
    ]);

    const firstSync = await syncMeetingsFromProvider({
      provider,
      forceMockAi: true,
    });
    try {
      expect(firstSync.processedMeetings).toHaveLength(1);
      expect(firstSync.pendingTranscriptIds).toEqual([`${uniqueId}-pending`]);

      // Second sync must NOT re-process the already processed meeting
      const secondSync = await syncMeetingsFromProvider({
        provider,
        forceMockAi: true,
      });
      expect(secondSync.processedMeetings).toHaveLength(0);
      expect(secondSync.skippedDuplicateIds).toContain(uniqueId);
    } finally {
      // Clean up temporary test fixture records so local DB stays spotless
      for (const m of firstSync.processedMeetings) {
        const allTasks = await listTasks();
        for (const t of allTasks.filter((t) => t.sourceMeetingId === m.id)) {
          await deleteTaskById(t.id);
        }
        const allCommitments = await listCommitments();
        for (const c of allCommitments.filter((c) => c.sourceMeetingId === m.id)) {
          await deleteCommitmentById(c.id);
        }
        await deleteMeetingById(m.id);
      }
    }
  });

  it("12. Falls back from gemini-3.8-flash to gemini-3.7-flash on 503 unavailability", async () => {
    const calledModels: string[] = [];
    const flakyGenerate: GenerateFn = async ({ model }) => {
      calledModels.push(model);
      if (model === "gemini-3.8-flash") {
        throw Object.assign(new Error("503 UNAVAILABLE: high demand"), {
          status: 503,
        });
      }
      return JSON.stringify({
        executiveSummary: "Fallback succeeded cleanly.",
        meetingObjective: "Verify fallback.",
        followUpReport: "## Summary\nFallback succeeded.",
        discussionPoints: [],
        decisions: [],
        blockers: [],
        myActionItems: [],
        otherActionItems: [],
        suggestedActions: [],
        followUps: [],
        commitments: [],
        unresolvedQuestions: [],
      });
    };

    const res = await analyzeWithFallback(
      {
        meetingTitle: "Fallback Test",
        meetingDate: "2026-12-10",
        userIdentity: "Harsh",
        participants: ["Harsh"],
        transcript: "Harsh: Testing fallback reliability.",
      },
      flakyGenerate,
      {
        primaryModel: "gemini-3.8-flash",
        fallbackModel: "gemini-3.7-flash",
        maxRetries: 1,
        sleep: async () => {},
        random: () => 0.5,
      }
    );

    expect(res.fallbackUsed).toBe(true);
    expect(res.modelUsed).toBe("gemini-3.7-flash");
    expect(calledModels).toEqual([
      "gemini-3.8-flash",
      "gemini-3.8-flash",
      "gemini-3.7-flash",
    ]);
  });

  it("13. Meeting Memory retrieves relevant source meetings & excerpts without fabricating history", async () => {
    const meetings: MeetingRecord[] = [
      {
        id: "m-perm",
        title: "Permissions Lab Architecture Review",
        meetingDate: "2026-12-04",
        participants: ["Harsh", "Chandan", "Ananya"],
        userIdentity: "Harsh",
        transcript:
          "Ananya: We decided to enforce least-privilege role presets in Permissions Lab.\nChandan: I will ship the School News caching endpoint.",
        analysis: {
          executiveSummary: "Finalized Permissions Lab least-privilege presets.",
          meetingObjective: "Finalize Permissions Lab security model.",
          followUpReport: "## Summary\nPermissions Lab presets finalized.",
          discussionPoints: [],
          decisions: [
            {
              decision: "Enforce least-privilege role presets in Permissions Lab",
              rationale: "Prevent accidental student data exposure",
              status: "finalized",
              ownerIfMentioned: "Ananya",
              supportingContext:
                "Ananya: We decided to enforce least-privilege role presets in Permissions Lab.",
            },
          ],
          blockers: [
            {
              title: "School News staging TLS expired",
              description: "Blocks QA verification.",
              impact: "high",
              ownerIfMentioned: "Chandan",
              supportingContext: "Staging TLS cert expired.",
            },
          ],
          myActionItems: [],
          otherActionItems: [],
          suggestedActions: [],
          followUps: [],
          commitments: [],
          unresolvedQuestions: [],
        },
        modelUsed: "gemini-3.8-flash",
        isMock: false,
        createdAt: "2026-12-04T10:00:00Z",
      },
    ];

    const citations = retrieveRelevantMemory(
      "What did we decide about Permissions Lab?",
      meetings,
      [],
      [],
      5
    );
    expect(citations.length).toBeGreaterThan(0);
    expect(citations[0].meetingId).toBe("m-perm");
    expect(citations[0].matchType).toBe("decision");

    const notFound = await queryMeetingMemory({
      query: "What did we decide about Quantum Rocket Propulsion?",
      meetings,
      tasks: [],
      commitments: [],
      forceMock: true,
    });
    expect(notFound.citations).toHaveLength(0);
    expect(notFound.answer).toMatch(/does not fabricate/i);
  });

  it("14. Computes weekly productivity metrics and grounded AI weekly review", async () => {
    const tasks: TaskRecord[] = [
      makeTask({
        id: "w-1",
        status: "completed",
        completedAt: "2026-12-09T12:00:00Z",
        createdAt: "2026-12-08T10:00:00Z",
      }),
      makeTask({
        id: "w-2",
        status: "pending",
        carryForwardCount: 3,
        explicitDeadline: "2026-12-08", // overdue on 2026-12-10
        createdAt: "2026-12-06T10:00:00Z",
      }),
      makeTask({
        id: "w-3",
        status: "pending",
        confirmed: false,
        carryForwardCount: 0,
        createdAt: "2026-12-10T08:00:00Z",
      }),
    ];

    const commitments: CommitmentRecord[] = [
      {
        id: "c-1",
        commitment: "Share updated prompt",
        owner: "Harsh",
        sourceMeetingId: "m-1",
        sourceMeeting: "Permissions Lab Sync",
        meetingDate: "2026-12-09",
        expectedDeadline: "2026-12-11",
        expectedDeadlineRaw: "by Friday",
        status: "open",
        relatedTaskId: "w-2",
        supportingContext: "Harsh: I will share the updated prompt by Friday.",
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-09T10:00:00Z",
        completedAt: null,
      },
    ];

    const metrics = computeWeeklyInsights({
      tasks,
      meetings: [],
      commitments,
      today: "2026-12-10",
      timezone: "Asia/Kolkata",
    });

    expect(metrics.tasksCompletedThisWeek).toBe(1);
    expect(metrics.overdueTasksCount).toBe(1);
    expect(metrics.tasksCarriedForwardActive).toBe(1);
    expect(metrics.repeatedlyDelayedTasks).toHaveLength(1);
    expect(metrics.repeatedlyDelayedTasks[0].id).toBe("w-2");
    expect(metrics.outstandingCommitmentsCount).toBe(1);
    expect(metrics.approachingCommitmentsCount).toBe(1);
    expect(metrics.awaitingConfirmationCount).toBe(1);
    expect(metrics.completionRatePercent).toBe(33);

    const review = await generateWeeklyAiReview({ metrics, forceMock: true });
    expect(review.summary).toContain("1 tasks");
    expect(review.observations.length).toBeGreaterThanOrEqual(2);
    expect(review.suggestedImprovements.length).toBeGreaterThanOrEqual(1);
  });

  it("15. Requests Wispr Flow view_transcript chunks with start_char pagination and fetches transcripts even when search_meetings omits them", async () => {
    // 1. Verify view_transcript: {} on page 1 and { start_char } on subsequent chunks
    const wisprSchema = { meeting_id: {}, view_transcript: {}, view_content: {} };
    expect(
      buildGetMeetingArgs({
        externalMeetingId: "mtg-42",
        schemaProps: wisprSchema,
        startChar: null,
        cursor: null,
      })
    ).toEqual({ meeting_id: "mtg-42", view_transcript: {} });

    expect(
      buildGetMeetingArgs({
        externalMeetingId: "mtg-42",
        schemaProps: wisprSchema,
        startChar: 12000,
        cursor: null,
      })
    ).toEqual({ meeting_id: "mtg-42", view_transcript: { start_char: 12000 } });

    // 2. Verify start_char continuation extraction and truncation footer stripping
    const truncatedChunk =
      "Harsh: I will ship the Wispr auto-sync fix tomorrow.\n[Truncated — pass start_char=12000 to continue]";
    expect(extractStartCharOffset(truncatedChunk)).toBe(12000);
    expect(stripTruncationMarker(truncatedChunk)).toBe(
      "Harsh: I will ship the Wispr auto-sync fix tomorrow."
    );

    const parsedPage = parseTranscriptPage({
      transcript: truncatedChunk,
      attendees: [{ name: "Harsh" }, { email: "chandan@example.com" }],
    });
    expect(parsedPage.nextStartChar).toBe(12000);
    expect(parsedPage.transcriptChunk).toBe(
      "Harsh: I will ship the Wispr auto-sync fix tomorrow."
    );
    expect(parsedPage.attendees).toEqual(["Harsh", "chandan@example.com"]);

    // 3. Verify markdown/text, table, and nested JSON search_meetings parsing
    const mdMeetings = extractMeetingsFromPayload(
      "## Weekly Product Sync\n- **Meeting ID:** `wispr-md-1`\n- Date: 2026-12-09T10:00:00Z\n\n## Design Review\n- Meeting ID: wispr-md-2\n- Date: Dec 10, 2026"
    );
    expect(mdMeetings).toHaveLength(2);
    expect(mdMeetings[0].externalId).toBe("wispr-md-1");
    expect(mdMeetings[0].title).toBe("Weekly Product Sync");
    expect(mdMeetings[0].hasEnded).toBe(true);
    expect(mdMeetings[1].externalId).toBe("wispr-md-2");
    expect(mdMeetings[1].title).toBe("Design Review");

    const nestedJsonMeetings = extractMeetingsFromPayload({
      data: {
        meetings: [
          {
            meeting_id: "wispr-nested-1",
            title: "Architecture Sync",
          },
        ],
      },
    });
    expect(nestedJsonMeetings).toHaveLength(1);
    expect(nestedJsonMeetings[0].externalId).toBe("wispr-nested-1");
    expect(nestedJsonMeetings[0].hasEnded).toBe(true);

    const tableMeetings = extractMeetingsFromPayload(
      "| Meeting ID | Title | Date |\n| --- | --- | --- |\n| `wispr-tbl-1` | Standup | 2026-12-11 |"
    );
    expect(tableMeetings).toHaveLength(1);
    expect(tableMeetings[0].externalId).toBe("wispr-tbl-1");
    expect(tableMeetings[0].title).toBe("Standup");

    const boolVtArgs = buildGetMeetingArgs({
      externalMeetingId: "mtg-bool-1",
      schemaProps: {
        meeting_id: { type: "string" },
        view_transcript: { type: "boolean" },
        start_char: { type: "number" },
      },
      startChar: 500,
      cursor: null,
    });
    expect(boolVtArgs).toEqual({
      meeting_id: "mtg-bool-1",
      view_transcript: true,
      start_char: 500,
    });

    const nestedTranscript = parseTranscriptPage({
      meeting: {
        transcript: [
          { speaker: "Harsh", text: "Let's ship the fix today." },
          { speaker: "Priya", text: "Agreed!" },
        ],
      },
    });
    expect(nestedTranscript.transcriptChunk).toBe(
      "Harsh: Let's ship the fix today.\nPriya: Agreed!"
    );

    // 4. Verify syncMeetingsFromProvider calls getFullTranscript even when search_meetings
    //    returns transcript: null and transcriptReady: false
    const uniqueId = `wispr-lazy-${Date.now()}`;
    let fetchedId: string | null = null;
    const lazyProvider: WisprMeetingProvider = {
      providerName: "wispr_flow",
      async listRecentMeetings() {
        return [
          {
            externalId: uniqueId,
            title: "Wispr Lazy Transcript Meeting",
            meetingDate: "2026-12-10",
            startedAt: "2026-12-10T09:00:00Z",
            endedAt: null,
            hasEnded: true,
            attendees: ["Harsh"],
            summary: null,
            notes: null,
            transcript: null,
            transcriptReady: false, // metadata-only listing!
          },
        ];
      },
      async getFullTranscript(id) {
        fetchedId = id;
        return {
          transcript:
            "Harsh: I will send the Wispr Flow rollout summary by Friday.\nAnanya: Sounds great, we decided to enable background sync.",
          summary: "Enabled Wispr Flow background sync.",
          notes: null,
          attendees: ["Harsh", "Ananya"],
          pagesFetched: 2,
        };
      },
    };

    const syncResult = await syncMeetingsFromProvider({
      provider: lazyProvider,
      forceMockAi: true,
    });
    try {
      expect(fetchedId).toBe(uniqueId);
      expect(syncResult.processedMeetings).toHaveLength(1);
      expect(syncResult.pendingTranscriptIds).toEqual([]);
    } finally {
      for (const m of syncResult.processedMeetings) {
        const allTasks = await listTasks();
        for (const t of allTasks.filter((t) => t.sourceMeetingId === m.id)) {
          await deleteTaskById(t.id);
        }
        const allCommitments = await listCommitments();
        for (const c of allCommitments.filter((c) => c.sourceMeetingId === m.id)) {
          await deleteCommitmentById(c.id);
        }
        await deleteMeetingById(m.id);
      }
    }
  });

  it("clamps MCP limit to schema bounds and handles timezone-naive or unparseable ended_at in normalizeRemoteMeeting", () => {
    expect(clampLimitToSchema(25, { type: "integer", maximum: 10 })).toBe(10);
    expect(clampLimitToSchema(25, { type: "integer", exclusiveMaximum: 21 })).toBe(20);
    expect(clampLimitToSchema(0, { type: "integer", minimum: 1, maximum: 50 })).toBe(1);
    expect(clampLimitToSchema(25, { type: "integer" })).toBe(25);

    // Timezone-naive local timestamp (e.g. IST meeting parsed on UTC server) should not be falsely marked active
    const futureNaive = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .replace("Z", "");
    const naiveMeeting = normalizeRemoteMeeting({
      meeting_id: "naive-tz-1",
      title: "IST Local Time Meeting",
      started_at: futureNaive,
    });
    expect(naiveMeeting?.hasEnded).toBe(true);

    // Unparseable ended_at string should still be treated as ended
    const unparseableEnded = normalizeRemoteMeeting({
      meeting_id: "unparseable-ended-1",
      title: "Formatted End Time Meeting",
      ended_at: "Today at 3:00 PM IST",
    });
    expect(unparseableEnded?.hasEnded).toBe(true);

    // Explicit future UTC ISO timestamp without content remains not-yet-ended
    const futureUtc = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const upcomingUtc = normalizeRemoteMeeting({
      meeting_id: "future-utc-1",
      title: "Upcoming Sync",
      started_at: futureUtc,
      ended_at: futureUtc,
    });
    expect(upcomingUtc?.hasEnded).toBe(false);

    // Double-nested transcript_text payload extracts cleanly
    const deepParsed = parseTranscriptPage({
      data: {
        meeting: {
          transcript_text: "Harsh: Reviewing Q4 launch checklist.",
          ai_summary: "Reviewed Q4 launch checklist.",
        },
      },
    });
    expect(deepParsed.transcriptChunk).toBe("Harsh: Reviewing Q4 launch checklist.");
    expect(deepParsed.summary).toBe("Reviewed Q4 launch checklist.");
  });

  it("matches only user-owned tasks via isOwnerMatchingUser and isMyTask", () => {
    expect(isOwnerMatchingUser("Harsh", "Harsh")).toBe(true);
    expect(isOwnerMatchingUser("Harsh Sharma", "Harsh")).toBe(true);
    expect(isOwnerMatchingUser("Harsh", "Harsh Sharma")).toBe(true);
    expect(isOwnerMatchingUser("me", "Harsh")).toBe(true);
    expect(isOwnerMatchingUser("Harshita", "Harsh")).toBe(false);
    expect(isOwnerMatchingUser("Priya", "Harsh")).toBe(false);

    expect(isMyTask({ category: "mine", assignedPerson: "Harsh" }, "Harsh")).toBe(true);
    expect(isMyTask({ category: "other", assignedPerson: "Priya" }, "Harsh")).toBe(false);
    expect(isMyTask({ category: "other", assignedPerson: "Harsh" }, "Harsh")).toBe(false);
    expect(isMyTask({ category: "suggested", assignedPerson: "Priya" }, "Harsh")).toBe(false);
    expect(isMyTask({ category: "mine", assignedPerson: "Priya" }, "Harsh")).toBe(false);
  });
});
