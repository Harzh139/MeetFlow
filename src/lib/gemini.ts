import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MEETING_ANALYSIS_SCHEMA,
  MeetingAnalysisSchema,
} from "@/lib/schema";
import { runMockMeetingAnalysis } from "@/lib/mock-analyzer";
import {
  getWeekdayName,
  resolveDeadlineFromMeetingDate,
} from "@/lib/deadlines";
import type {
  AnalyzeResponsePayload,
  AnalysisAttempt,
  ExtractedTask,
  MeetingAnalysis,
} from "@/types/meetflow";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.7-flash";

/** Max retries on the same model for transient errors (so up to 3 calls per model). */
export const MAX_RETRIES_PER_MODEL = 2;

export function getConfiguredGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_GEMINI_MODEL;
}

export function getConfiguredFallbackModel(): string | null {
  const raw = process.env.GEMINI_FALLBACK_MODEL;
  if (raw === undefined) return DEFAULT_GEMINI_FALLBACK_MODEL;
  const configured = raw.trim();
  // Explicitly empty value disables fallback.
  return configured.length > 0 ? configured : null;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isMockModeForced(): boolean {
  return process.env.MOCK_AI?.toLowerCase() === "true";
}

function buildSystemInstruction(userIdentity: string, meetingDate: string): string {
  const weekday = getWeekdayName(meetingDate);
  const meetingDateLabel = weekday ? `${meetingDate} (${weekday})` : meetingDate;

  return [
    "You are MeetFlow's precision Meeting-to-Action Intelligence Engine.",
    "Your job is to analyze meeting transcripts and return a strictly structured JSON object matching the provided schema.",
    "",
    "CRITICAL GROUNDING, DEADLINE & OWNERSHIP RULES:",
    "1. NEVER invent commitments, task owners, deadlines, or decisions that are not supported by the transcript.",
    "2. NEVER assume a task's scheduled date is its deadline.",
    "3. Only populate explicitDeadline (due_date) when a specific deadline is explicitly stated or clearly established in the meeting. If no deadline is mentioned, BOTH explicitDeadline and explicitDeadlineRaw MUST be null.",
    `4. Relative deadlines such as "tomorrow", "next Monday", and "by Friday" MUST be resolved strictly using the meeting date (${meetingDateLabel}), NEVER the current date. Always copy the exact spoken deadline phrase into explicitDeadlineRaw.`,
    "5. Distinguish clearly between the primary task owner (assignedPerson) and other people involved in completing, reviewing, or collaborating on the task (involvedPeople). Do NOT assign someone as the owner just because they are involved or mentioned.",
    "6. Use assignmentType accurately: 'explicit' if directly assigned or accepted, 'strongly_inferred' if strongly implied by role/context without confirmation, 'suggested' for recommended follow-ups, 'unclear' if ownership is ambiguous, 'unassigned' if no owner was named. Only 'explicit' items belong in myActionItems or otherActionItems; place 'strongly_inferred', 'suggested', 'unclear', and 'unassigned' items in suggestedActions so the user can confirm.",
    "7. NEVER increase assignmentConfidence simply because a person's name appears in the discussion. Only mark assignmentConfidence as 'high' when the owner explicitly commits or is directly and unambiguously assigned.",
    "8. Keep explicit commitments (myActionItems and otherActionItems) strictly separate from suggestions, ideas, and tentative follow-ups (suggestedActions).",
    `9. Categorize ONLY explicitly committed tasks directly owned by "${userIdentity}" (or matching aliases of "${userIdentity}") under myActionItems. NEVER place tasks owned by other teammates or general group/team-wide tasks into myActionItems.`,
    "10. Categorize explicitly committed tasks owned by another named participant under otherActionItems.",
    "11. For decisions, classify each decision's status as 'finalized' or 'pending_approval' and include rationale when stated.",
    "12. Extract followUps (promises, future discussions, expected deliverables) and explicit commitments (promises like 'I will finish this tomorrow' or 'I'll share the prompt by Friday'). NEVER treat hypothetical statements, 'maybe', or suggestions as commitments.",
    "13. Every extracted task, decision, blocker, follow-up, and commitment MUST include a verbatim or near-verbatim supportingContext quote from the transcript.",
    "14. Produce a crisp executiveSummary, meetingObjective, and a shareable Markdown followUpReport.",
  ].join("\n");
}

function sanitizeTasks(
  tasks: ExtractedTask[],
  meetingTitle: string,
  meetingDate: string
): ExtractedTask[] {
  return tasks.map((task) => {
    const owner = task.assignedPerson?.trim() || null;
    const rawDeadline = task.explicitDeadlineRaw?.trim() || null;

    // Enforce Rule 2, 3 & 5:
    // - If no explicit deadline phrasing was captured from the transcript, due_date MUST be null.
    // - If relative/explicit deadline phrasing WAS captured, deterministically resolve against meetingDate.
    let resolvedDeadline: string | null = null;
    if (rawDeadline) {
      const deterministic = resolveDeadlineFromMeetingDate(
        rawDeadline,
        meetingDate
      );
      resolvedDeadline =
        deterministic.dueDate ?? task.explicitDeadline?.trim() ?? null;
    }

    // Enforce Rule 6, 7 & 9:
    // - Distinct owner vs involvedPeople
    // - Ambiguous/unassigned ownership never gets inflated confidence
    const ownerLower = owner?.toLowerCase() ?? "";
    const involvedPeople = Array.from(
      new Set(
        (task.involvedPeople ?? [])
          .map((p) => p.trim())
          .filter((p) => p.length > 0 && p.toLowerCase() !== ownerLower)
      )
    );

    let assignmentType = task.assignmentType ?? (owner ? "explicit" : "unassigned");
    if (!owner && assignmentType === "explicit") {
      assignmentType = "unassigned";
    }

    let assignmentConfidence = task.assignmentConfidence ?? "medium";
    if (
      !owner ||
      assignmentType === "unclear" ||
      assignmentType === "unassigned" ||
      assignmentType === "suggested"
    ) {
      assignmentConfidence = "low";
    } else if (
      assignmentType === "strongly_inferred" &&
      assignmentConfidence === "high"
    ) {
      assignmentConfidence = "medium";
    }

    return {
      ...task,
      sourceMeeting: meetingTitle,
      assignedPerson: owner,
      assignmentType,
      assignmentConfidence,
      involvedPeople,
      explicitDeadline: resolvedDeadline,
      explicitDeadlineRaw: resolvedDeadline ? rawDeadline : null,
    };
  });
}

function normalizeAnalysis(
  analysis: MeetingAnalysis,
  meetingTitle: string,
  meetingDate: string
): MeetingAnalysis {
  const sanitizedCommitments = (analysis.commitments ?? [])
    .filter((c) => {
      // Guardrail: never treat hypothetical statements as promises
      const lower = `${c.commitment} ${c.supportingContext}`.toLowerCase();
      if (
        /\b(maybe|perhaps|might|could possibly|if we want|hypothetical|what if)\b/.test(
          lower
        ) &&
        !/\b(i will|i'll|will definitely|promise|commit)\b/.test(lower)
      ) {
        return false;
      }
      return true;
    })
    .map((c) => {
      const raw = c.expectedDeadlineRaw?.trim() || null;
      let resolved: string | null = null;
      if (raw) {
        const det = resolveDeadlineFromMeetingDate(raw, meetingDate);
        resolved = det.dueDate ?? c.expectedDeadline?.trim() ?? null;
      }
      return {
        ...c,
        expectedDeadline: resolved,
        expectedDeadlineRaw: resolved ? raw : null,
      };
    });

  return {
    ...analysis,
    meetingObjective: analysis.meetingObjective ?? "",
    decisions: (analysis.decisions ?? []).map((d) => ({
      ...d,
      status: d.status ?? "finalized",
    })),
    followUps: analysis.followUps ?? [],
    commitments: sanitizedCommitments,
    myActionItems: sanitizeTasks(
      analysis.myActionItems,
      meetingTitle,
      meetingDate
    ),
    otherActionItems: sanitizeTasks(
      analysis.otherActionItems,
      meetingTitle,
      meetingDate
    ),
    suggestedActions: sanitizeTasks(
      analysis.suggestedActions,
      meetingTitle,
      meetingDate
    ),
  };
}

export class GeminiAnalysisError extends Error {
  public readonly statusCode: number;
  public readonly retryable: boolean;
  public readonly attempts: AnalysisAttempt[];

  constructor(
    message: string,
    statusCode = 502,
    retryable = true,
    attempts: AnalysisAttempt[] = []
  ) {
    super(message);
    this.name = "GeminiAnalysisError";
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.attempts = attempts;
  }
}

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

export type ErrorKind =
  | "transient" // 503 / 429 / 5xx / network — retry, then fallback
  | "auth" // invalid / missing key, permission denied — never fallback
  | "bad_request" // malformed request — never fallback
  | "model_not_found" // model id unavailable to this key — never retry, but see below
  | "other"; // anything else — never fallback

export interface ClassifiedError {
  kind: ErrorKind;
  status: number | null;
  userMessage: string;
}

function extractStatus(err: unknown): number | null {
  if (typeof err === "object" && err !== null) {
    const e = err as { status?: unknown; code?: unknown; message?: unknown };
    if (typeof e.status === "number") return e.status;
    if (typeof e.code === "number") return e.code;
    if (typeof e.message === "string") {
      // @google/genai often embeds JSON like {"error":{"code":503,"status":"UNAVAILABLE"}}
      const jsonCode = e.message.match(/"code"\s*:\s*(\d{3})/);
      if (jsonCode) return Number(jsonCode[1]);
      const leading = e.message.match(/\b(4\d{2}|5\d{2})\b/);
      if (leading) return Number(leading[1]);
    }
  }
  return null;
}

export function classifyGeminiError(
  err: unknown,
  model: string
): ClassifiedError {
  const status = extractStatus(err);
  const message = err instanceof Error ? err.message : String(err ?? "");
  const upper = message.toUpperCase();

  if (
    status === 401 ||
    status === 403 ||
    /API[_ ]KEY (NOT VALID|INVALID)|PERMISSION_DENIED|UNAUTHENTICATED/.test(upper)
  ) {
    return {
      kind: "auth",
      status: status ?? 401,
      userMessage:
        "The Gemini API key was rejected. Check that GEMINI_API_KEY is valid and has access to the configured models.",
    };
  }

  if (status === 404 || /NOT_FOUND|IS NOT FOUND|MODEL.*NOT SUPPORTED/.test(upper)) {
    return {
      kind: "model_not_found",
      status: status ?? 404,
      userMessage: `Model "${model}" was not found or is not available for this API key. Check GEMINI_MODEL / GEMINI_FALLBACK_MODEL.`,
    };
  }

  if (status === 400 || status === 413 || status === 422 || /INVALID_ARGUMENT/.test(upper)) {
    return {
      kind: "bad_request",
      status: status ?? 400,
      userMessage:
        "Gemini rejected the request as invalid (the transcript may be too large or malformed). Try shortening the transcript.",
    };
  }

  if (
    status === 429 ||
    status === 408 ||
    (status !== null && status >= 500 && status <= 599) ||
    /UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|OVERLOADED|HIGH DEMAND|ECONNRESET|ETIMEDOUT|ENOTFOUND|FETCH FAILED|NETWORK/.test(
      upper
    )
  ) {
    return {
      kind: "transient",
      status: status ?? 503,
      userMessage:
        status === 429
          ? `Gemini rate limit reached for "${model}".`
          : `Gemini model "${model}" is temporarily unavailable (high demand).`,
    };
  }

  return {
    kind: "other",
    status,
    userMessage: "Gemini returned an unexpected error. Please try again.",
  };
}

// ---------------------------------------------------------------------------
// Retry + fallback orchestration (dependency-injectable for tests)
// ---------------------------------------------------------------------------

export interface GenerateRequest {
  model: string;
  contents: string;
  systemInstruction: string;
}

/** Returns raw response text from the model, or throws the SDK error. */
export type GenerateFn = (request: GenerateRequest) => Promise<string | undefined>;

export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
}

const defaultRetryOptions: RetryOptions = {
  maxRetries: MAX_RETRIES_PER_MODEL,
  baseDelayMs: 800,
  maxDelayMs: 8000,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

/** Exponential backoff with full-ish jitter: base * 2^n, +/- up to 50%. */
export function computeBackoffDelay(
  retryIndex: number,
  opts: Pick<RetryOptions, "baseDelayMs" | "maxDelayMs" | "random">
): number {
  const exp = Math.min(opts.maxDelayMs, opts.baseDelayMs * 2 ** retryIndex);
  const jitterFactor = 0.5 + opts.random(); // 0.5x – 1.5x
  return Math.round(Math.min(opts.maxDelayMs, exp * jitterFactor));
}

interface ModelRunSuccess {
  ok: true;
  analysis: MeetingAnalysis;
}
interface ModelRunFailure {
  ok: false;
  /** true when the failure may be resolved by trying another model */
  fallbackEligible: boolean;
  error: GeminiAnalysisError;
}

async function runModelWithRetries(
  model: string,
  request: Omit<GenerateRequest, "model">,
  generate: GenerateFn,
  opts: RetryOptions,
  attempts: AnalysisAttempt[]
): Promise<ModelRunSuccess | ModelRunFailure> {
  let lastTransient: ClassifiedError | null = null;

  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    let text: string | undefined;
    try {
      text = await generate({ model, ...request });
    } catch (err) {
      const classified = classifyGeminiError(err, model);
      attempts.push({
        model,
        attempt: attempt + 1,
        outcome: classified.kind === "transient" ? "transient_error" : "fatal_error",
        status: classified.status,
        message: classified.userMessage,
      });

      if (classified.kind === "transient") {
        lastTransient = classified;
        if (attempt < opts.maxRetries) {
          await opts.sleep(computeBackoffDelay(attempt, opts));
          continue;
        }
        break; // retries exhausted -> fallback eligible
      }

      // Non-retryable: auth, bad request, model not found, other. No fallback.
      const retryableByUser = classified.kind === "other";
      return {
        ok: false,
        fallbackEligible: false,
        error: new GeminiAnalysisError(
          classified.userMessage,
          classified.kind === "auth" ? 401 : classified.kind === "bad_request" ? 400 : 502,
          retryableByUser,
          attempts
        ),
      };
    }

    // Validate response (empty / invalid JSON / schema mismatch count as transient output failures)
    const validation = validateModelOutput(text);
    if (validation.ok) {
      attempts.push({ model, attempt: attempt + 1, outcome: "success", status: 200, message: null });
      return { ok: true, analysis: validation.analysis };
    }

    attempts.push({
      model,
      attempt: attempt + 1,
      outcome: "invalid_response",
      status: 200,
      message: validation.reason,
    });
    lastTransient = {
      kind: "transient",
      status: 502,
      userMessage: `Model "${model}" returned an invalid response (${validation.reason}).`,
    };
    if (attempt < opts.maxRetries) {
      await opts.sleep(computeBackoffDelay(attempt, opts));
      continue;
    }
  }

  return {
    ok: false,
    fallbackEligible: true,
    error: new GeminiAnalysisError(
      lastTransient?.userMessage ?? `Model "${model}" failed.`,
      lastTransient?.status === 429 ? 429 : 503,
      true,
      attempts
    ),
  };
}

function validateModelOutput(
  text: string | undefined
): { ok: true; analysis: MeetingAnalysis } | { ok: false; reason: string } {
  if (!text || !text.trim()) return { ok: false, reason: "empty response" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "malformed JSON" };
  }
  const parsed = MeetingAnalysisSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      reason: `schema validation failed at ${issue.path.join(".") || "root"}`,
    };
  }
  return { ok: true, analysis: parsed.data };
}

export interface LiveAnalysisResult {
  analysis: MeetingAnalysis;
  modelUsed: string;
  primaryModel: string;
  fallbackModel: string | null;
  fallbackUsed: boolean;
  attempts: AnalysisAttempt[];
}

/**
 * Runs the primary model with retries; on exhausted transient failures switches to the
 * fallback model (same system prompt, transcript and schema). Never saves anything —
 * persistence only happens in a separate, deduplicated save step after user review,
 * so retries can never create duplicate tasks.
 */
export async function analyzeWithFallback(
  params: {
    meetingTitle: string;
    meetingDate: string;
    userIdentity: string;
    participants: string[];
    transcript: string;
  },
  generate: GenerateFn,
  overrides: Partial<RetryOptions> & {
    primaryModel?: string;
    fallbackModel?: string | null;
  } = {}
): Promise<LiveAnalysisResult> {
  const opts: RetryOptions = { ...defaultRetryOptions, ...overrides };
  const primaryModel = overrides.primaryModel ?? getConfiguredGeminiModel();
  const fallbackModel =
    overrides.fallbackModel !== undefined
      ? overrides.fallbackModel
      : getConfiguredFallbackModel();

  const request = {
    contents: [
      `Meeting Title: ${params.meetingTitle}`,
      `Meeting Date: ${params.meetingDate}`,
      `Current User ("Me"): ${params.userIdentity}`,
      `Known Participants: ${params.participants.length > 0 ? params.participants.join(", ") : "Infer from transcript"}`,
      "",
      "--- TRANSCRIPT START ---",
      params.transcript,
      "--- TRANSCRIPT END ---",
    ].join("\n"),
    systemInstruction: buildSystemInstruction(
      params.userIdentity,
      params.meetingDate
    ),
  };

  const attempts: AnalysisAttempt[] = [];

  const primary = await runModelWithRetries(primaryModel, request, generate, opts, attempts);
  if (primary.ok) {
    return {
      analysis: normalizeAnalysis(
        primary.analysis,
        params.meetingTitle,
        params.meetingDate
      ),
      modelUsed: primaryModel,
      primaryModel,
      fallbackModel,
      fallbackUsed: false,
      attempts,
    };
  }

  if (!primary.fallbackEligible) {
    throw primary.error;
  }

  if (!fallbackModel || fallbackModel === primaryModel) {
    throw new GeminiAnalysisError(
      `${primary.error.message} No fallback model is configured. Your transcript is preserved — please retry shortly.`,
      primary.error.statusCode,
      true,
      attempts
    );
  }

  const fallback = await runModelWithRetries(fallbackModel, request, generate, opts, attempts);
  if (fallback.ok) {
    return {
      analysis: normalizeAnalysis(
        fallback.analysis,
        params.meetingTitle,
        params.meetingDate
      ),
      modelUsed: fallbackModel,
      primaryModel,
      fallbackModel,
      fallbackUsed: true,
      attempts,
    };
  }

  const fallbackReason = fallback.error.message;
  throw new GeminiAnalysisError(
    fallback.fallbackEligible
      ? `Both "${primaryModel}" and fallback "${fallbackModel}" are currently unavailable. Your transcript has been preserved — please retry in a minute.`
      : `${primary.error.message} Fallback "${fallbackModel}" also failed: ${fallbackReason}`,
    fallback.error.statusCode,
    fallback.error.retryable,
    attempts
  );
}

function createSdkGenerateFn(apiKey: string): GenerateFn {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, contents, systemInstruction }) => {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: GEMINI_MEETING_ANALYSIS_SCHEMA,
        temperature: 0.1,
      },
    });
    return response.text;
  };
}

export async function analyzeMeetingTranscript(params: {
  meetingTitle: string;
  meetingDate: string;
  userIdentity: string;
  participants: string[];
  transcript: string;
  forceMock?: boolean;
  primaryModel?: string;
  fallbackModel?: string | null;
}): Promise<AnalyzeResponsePayload> {
  const configuredModel = params.primaryModel?.trim() || getConfiguredGeminiModel();
  const fallbackModel =
    params.fallbackModel !== undefined
      ? params.fallbackModel
      : getConfiguredFallbackModel();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const shouldUseMock =
    Boolean(params.forceMock) || isMockModeForced() || !apiKey;

  if (shouldUseMock) {
    const mockReason = params.forceMock
      ? "Mock mode requested for development testing."
      : isMockModeForced()
        ? "MOCK_AI=true is enabled in environment variables."
        : "GEMINI_API_KEY is not configured; using grounded local Mock Mode.";

    const mockAnalysis = normalizeAnalysis(
      runMockMeetingAnalysis(params),
      params.meetingTitle,
      params.meetingDate
    );

    return {
      analysis: mockAnalysis,
      modelUsed: `mock (${configuredModel} schema)`,
      configuredModel,
      fallbackModel,
      fallbackUsed: false,
      attempts: [],
      isMock: true,
      mockReason,
      analyzedAt: new Date().toISOString(),
    };
  }

  const result = await analyzeWithFallback(params, createSdkGenerateFn(apiKey!), {
    primaryModel: configuredModel,
    fallbackModel,
  });

  return {
    analysis: result.analysis,
    modelUsed: result.modelUsed,
    configuredModel: result.primaryModel,
    fallbackModel: result.fallbackModel,
    fallbackUsed: result.fallbackUsed,
    attempts: result.attempts,
    isMock: false,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Generic resilient Gemini call with primary -> fallback model retry for
 * Meeting Memory Q&A and Weekly Productivity Review.
 */
export async function generateGeminiTextWithFallback(params: {
  contents: string;
  systemInstruction: string;
  responseSchema?: import("@google/genai").Schema;
  primaryModel?: string;
  fallbackModel?: string | null;
}): Promise<{ text: string; modelUsed: string; fallbackUsed: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiAnalysisError("GEMINI_API_KEY is not configured.", 401, false);
  }

  const ai = new GoogleGenAI({ apiKey });
  const primary = params.primaryModel?.trim() || getConfiguredGeminiModel();
  const fallback =
    params.fallbackModel !== undefined
      ? params.fallbackModel
      : getConfiguredFallbackModel();
  const models = fallback && fallback !== primary ? [primary, fallback] : [primary];

  let lastErr: unknown = null;
  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            systemInstruction: params.systemInstruction,
            temperature: 0.2,
            ...(params.responseSchema
              ? {
                  responseMimeType: "application/json",
                  responseSchema: params.responseSchema,
                }
              : {}),
          },
        });
        if (res.text && res.text.trim()) {
          return {
            text: res.text.trim(),
            modelUsed: model,
            fallbackUsed: mIdx > 0,
          };
        }
      } catch (err) {
        lastErr = err;
        const classified = classifyGeminiError(err, model);
        if (classified.kind !== "transient") {
          throw new GeminiAnalysisError(
            classified.userMessage,
            classified.status ?? 502,
            false
          );
        }
        if (attempt === 0) {
          await defaultRetryOptions.sleep(
            computeBackoffDelay(attempt, defaultRetryOptions)
          );
        }
      }
    }
  }

  const classified = classifyGeminiError(lastErr, models[models.length - 1]);
  throw new GeminiAnalysisError(
    classified.userMessage,
    classified.status ?? 503,
    true
  );
}
