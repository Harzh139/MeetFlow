import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MEETING_ANALYSIS_SCHEMA,
  MeetingAnalysisSchema,
} from "@/lib/schema";
import { runMockMeetingAnalysis } from "@/lib/mock-analyzer";
import type {
  AnalyzeResponsePayload,
  ExtractedTask,
  MeetingAnalysis,
} from "@/types/meetflow";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export function getConfiguredGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_GEMINI_MODEL;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isMockModeForced(): boolean {
  return process.env.MOCK_AI?.toLowerCase() === "true";
}

function buildSystemInstruction(userIdentity: string, meetingDate: string): string {
  return [
    "You are MeetFlow's precision Meeting-to-Action Intelligence Engine.",
    "Your job is to analyze meeting transcripts and return a strictly structured JSON object matching the provided schema.",
    "",
    "CRITICAL GROUNDING & ANTI-HALLUCINATION RULES:",
    "1. NEVER invent commitments, task owners, deadlines, or decisions that are not supported by the transcript.",
    "2. If no deadline is explicitly stated for a task, set explicitDeadline to null and explicitDeadlineRaw to null.",
    "3. If a relative deadline IS explicitly stated (e.g., 'by Friday', 'tomorrow'), resolve explicitDeadline to YYYY-MM-DD using meetingDate (" +
      meetingDate +
      ") and preserve the exact spoken phrase in explicitDeadlineRaw.",
    "4. If no person is explicitly assigned to a task, set assignedPerson to null, assignmentConfidence to 'low', and place the item in suggestedActions.",
    `5. Categorize explicitly committed tasks assigned to "${userIdentity}" (or matching aliases of "${userIdentity}") under myActionItems.`,
    "6. Categorize explicitly committed tasks assigned to other named participants under otherActionItems.",
    "7. Categorize implied follow-ups, tentative suggestions ('maybe we should...'), or unconfirmed/unassigned items under suggestedActions with a clear reasonForSuggestion.",
    "8. Every extracted task, decision, and blocker MUST include a verbatim or near-verbatim supportingContext quote from the transcript.",
    "9. Produce a crisp executiveSummary and a shareable Markdown followUpReport.",
  ].join("\n");
}

function sanitizeTasks(
  tasks: ExtractedTask[],
  meetingTitle: string
): ExtractedTask[] {
  return tasks.map((task) => ({
    ...task,
    sourceMeeting: meetingTitle,
    assignedPerson: task.assignedPerson?.trim() || null,
    explicitDeadline: task.explicitDeadline?.trim() || null,
    explicitDeadlineRaw: task.explicitDeadlineRaw?.trim() || null,
  }));
}

function normalizeAnalysis(
  analysis: MeetingAnalysis,
  meetingTitle: string
): MeetingAnalysis {
  return {
    ...analysis,
    myActionItems: sanitizeTasks(analysis.myActionItems, meetingTitle),
    otherActionItems: sanitizeTasks(analysis.otherActionItems, meetingTitle),
    suggestedActions: sanitizeTasks(analysis.suggestedActions, meetingTitle),
  };
}

export class GeminiAnalysisError extends Error {
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(message: string, statusCode = 502, retryable = true) {
    super(message);
    this.name = "GeminiAnalysisError";
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export async function analyzeMeetingTranscript(params: {
  meetingTitle: string;
  meetingDate: string;
  userIdentity: string;
  participants: string[];
  transcript: string;
  forceMock?: boolean;
}): Promise<AnalyzeResponsePayload> {
  const configuredModel = getConfiguredGeminiModel();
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
      params.meetingTitle
    );

    return {
      analysis: mockAnalysis,
      modelUsed: `mock (${configuredModel} schema)`,
      configuredModel,
      isMock: true,
      mockReason,
      analyzedAt: new Date().toISOString(),
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    `Meeting Title: ${params.meetingTitle}`,
    `Meeting Date: ${params.meetingDate}`,
    `Current User ("Me"): ${params.userIdentity}`,
    `Known Participants: ${params.participants.length > 0 ? params.participants.join(", ") : "Infer from transcript"}`,
    "",
    "--- TRANSCRIPT START ---",
    params.transcript,
    "--- TRANSCRIPT END ---",
  ].join("\n");

  let rawText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model: configuredModel,
      contents: prompt,
      config: {
        systemInstruction: buildSystemInstruction(
          params.userIdentity,
          params.meetingDate
        ),
        responseMimeType: "application/json",
        responseSchema: GEMINI_MEETING_ANALYSIS_SCHEMA,
        temperature: 0.1,
      },
    });
    rawText = response.text;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Gemini API error";
    const isAuthError = /api key|unauthorized|401|403/i.test(message);
    throw new GeminiAnalysisError(
      `Gemini (${configuredModel}) request failed: ${message}`,
      isAuthError ? 401 : 502,
      !isAuthError
    );
  }

  if (!rawText || !rawText.trim()) {
    throw new GeminiAnalysisError(
      `Gemini (${configuredModel}) returned an empty response.`,
      502,
      true
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new GeminiAnalysisError(
      `Gemini (${configuredModel}) returned invalid JSON. Please retry.`,
      502,
      true
    );
  }

  const validation = MeetingAnalysisSchema.safeParse(parsedJson);
  if (!validation.success) {
    const issueSummary = validation.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new GeminiAnalysisError(
      `AI response failed JSON schema validation: ${issueSummary}`,
      502,
      true
    );
  }

  const normalized = normalizeAnalysis(validation.data, params.meetingTitle);

  return {
    analysis: normalized,
    modelUsed: configuredModel,
    configuredModel,
    isMock: false,
    analyzedAt: new Date().toISOString(),
  };
}
