import { z } from "zod";
import { Type, type Schema } from "@google/genai";

export const AssignmentConfidenceSchema = z.enum(["high", "medium", "low"]);
export const AssignmentTypeSchema = z.enum([
  "explicit",
  "strongly_inferred",
  "suggested",
  "unclear",
  "unassigned",
]);
export const TaskPrioritySchema = z.enum(["urgent", "high", "medium", "low"]);
export const TaskStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "deferred",
]);
export const TaskCategorySchema = z.enum(["mine", "other", "suggested"]);
export const BlockerImpactSchema = z.enum(["high", "medium", "low"]);
export const DecisionStatusSchema = z.enum(["finalized", "pending_approval"]);
export const CommitmentStatusSchema = z.enum([
  "open",
  "completed",
  "at_risk",
  "dismissed",
]);

const IsoDateOrNullSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date format")
  .nullable();

export const DiscussionPointSchema = z.object({
  topic: z.string().min(1),
  summary: z.string().min(1),
  keyTakeaways: z.array(z.string()).default([]),
  speakers: z.array(z.string()).default([]),
});

export const DecisionItemSchema = z.object({
  decision: z.string().min(1),
  rationale: z.string().default(""),
  status: DecisionStatusSchema.default("finalized"),
  ownerIfMentioned: z.string().nullable().default(null),
  supportingContext: z.string().min(1),
});

export const BlockerItemSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  impact: BlockerImpactSchema.default("medium"),
  ownerIfMentioned: z.string().nullable().default(null),
  supportingContext: z.string().min(1),
});

export const UnresolvedQuestionSchema = z.object({
  question: z.string().min(1),
  context: z.string().default(""),
  raisedByIfMentioned: z.string().nullable().default(null),
});

export const FollowUpItemSchema = z.object({
  item: z.string().min(1),
  ownerIfMentioned: z.string().nullable().default(null),
  expectedDeliverable: z.string().default(""),
  dueDateIfMentioned: IsoDateOrNullSchema.default(null),
  supportingContext: z.string().min(1),
});

export const ExtractedCommitmentSchema = z.object({
  commitment: z.string().min(1),
  owner: z.string().min(1),
  expectedDeadline: IsoDateOrNullSchema.default(null),
  expectedDeadlineRaw: z.string().nullable().default(null),
  supportingContext: z.string().min(1),
  relatedTaskTitle: z.string().nullable().default(null),
});

export const ExtractedTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  assignedPerson: z.string().nullable().default(null),
  assignmentType: AssignmentTypeSchema.default("explicit"),
  assignmentConfidence: AssignmentConfidenceSchema.default("medium"),
  involvedPeople: z.array(z.string()).default([]),
  priority: TaskPrioritySchema.default("medium"),
  explicitDeadline: IsoDateOrNullSchema.default(null),
  explicitDeadlineRaw: z.string().nullable().default(null),
  sourceMeeting: z.string().min(1),
  supportingContext: z.string().min(1),
  status: TaskStatusSchema.default("pending"),
  reasonForSuggestion: z.string().nullable().optional(),
});

export const MeetingAnalysisSchema = z.object({
  executiveSummary: z.string().min(1),
  meetingObjective: z.string().default(""),
  followUpReport: z.string().min(1),
  discussionPoints: z.array(DiscussionPointSchema).default([]),
  decisions: z.array(DecisionItemSchema).default([]),
  blockers: z.array(BlockerItemSchema).default([]),
  myActionItems: z.array(ExtractedTaskSchema).default([]),
  otherActionItems: z.array(ExtractedTaskSchema).default([]),
  suggestedActions: z.array(ExtractedTaskSchema).default([]),
  followUps: z.array(FollowUpItemSchema).default([]),
  commitments: z.array(ExtractedCommitmentSchema).default([]),
  unresolvedQuestions: z.array(UnresolvedQuestionSchema).default([]),
});

export const AnalyzeRequestSchema = z.object({
  meetingTitle: z.string().trim().min(1, "Meeting title is required").max(200),
  meetingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Meeting date must be YYYY-MM-DD"),
  userIdentity: z
    .string()
    .trim()
    .min(1, "Your name is required so MeetFlow can identify your action items")
    .max(100),
  participants: z.array(z.string().trim().min(1)).default([]),
  transcript: z
    .string()
    .trim()
    .min(30, "Transcript must be at least 30 characters long")
    .max(120000, "Transcript exceeds maximum length (120,000 characters)"),
  forceMock: z.boolean().optional(),
});

export const SaveMeetingTaskInputSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1).max(2000),
  assignedPerson: z.string().trim().nullable().default(null),
  assignmentType: AssignmentTypeSchema.default("explicit"),
  involvedPeople: z.array(z.string().trim().min(1)).default([]),
  category: TaskCategorySchema.default("mine"),
  assignmentConfidence: AssignmentConfidenceSchema.default("medium"),
  priority: TaskPrioritySchema.default("medium"),
  explicitDeadline: IsoDateOrNullSchema.default(null),
  explicitDeadlineRaw: z.string().nullable().default(null),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  sourceMeeting: z.string().trim().min(1).default("Manual Task"),
  supportingContext: z.string().trim().min(1).default("Created manually"),
  notes: z.string().max(4000).optional().default(""),
  disableRollover: z.boolean().optional().default(false),
  fixedDate: z.boolean().optional().default(false),
  status: TaskStatusSchema.default("pending"),
  confirmed: z.boolean().default(true),
  allowDuplicate: z.boolean().optional().default(false),
});

export const SaveMeetingRequestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  participants: z.array(z.string().trim().min(1)).default([]),
  userIdentity: z.string().trim().min(1),
  transcript: z.string().trim().min(1),
  analysis: MeetingAnalysisSchema,
  modelUsed: z.string().min(1),
  isMock: z.boolean().default(false),
  externalMeetingId: z.string().nullable().optional(),
  sourceProvider: z.enum(["manual", "wispr_flow"]).optional().default("manual"),
  processingStatus: z
    .enum(["pending_transcript", "processing", "processed", "failed"])
    .optional()
    .default("processed"),
  meetingEndedAt: z.string().nullable().optional(),
  tasks: z.array(SaveMeetingTaskInputSchema).default([]),
});

export const UpdateTaskRequestSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  assignedPerson: z.string().trim().nullable().optional(),
  assignmentType: AssignmentTypeSchema.optional(),
  involvedPeople: z.array(z.string().trim().min(1)).optional(),
  category: TaskCategorySchema.optional(),
  assignmentConfidence: AssignmentConfidenceSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  explicitDeadline: IsoDateOrNullSchema.optional(),
  explicitDeadlineRaw: z.string().nullable().optional(),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().max(4000).optional(),
  disableRollover: z.boolean().optional(),
  fixedDate: z.boolean().optional(),
  status: TaskStatusSchema.optional(),
  confirmed: z.boolean().optional(),
});

export const CreateCommitmentSchema = z.object({
  commitment: z.string().trim().min(1).max(500),
  owner: z.string().trim().min(1).max(120),
  sourceMeetingId: z.string().nullable().optional().default(null),
  sourceMeeting: z.string().trim().min(1).default("Manual Commitment"),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedDeadline: IsoDateOrNullSchema.optional().default(null),
  expectedDeadlineRaw: z.string().nullable().optional().default(null),
  status: CommitmentStatusSchema.optional().default("open"),
  relatedTaskId: z.string().nullable().optional().default(null),
  supportingContext: z.string().trim().min(1).default("Added manually"),
});

export const UpdateCommitmentSchema = z.object({
  commitment: z.string().trim().min(1).max(500).optional(),
  owner: z.string().trim().min(1).max(120).optional(),
  expectedDeadline: IsoDateOrNullSchema.optional(),
  expectedDeadlineRaw: z.string().nullable().optional(),
  status: CommitmentStatusSchema.optional(),
  relatedTaskId: z.string().nullable().optional(),
});

export const UpdateSettingsSchema = z.object({
  userIdentity: z.string().trim().min(1).max(100).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
  dailyRolloverTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Expected HH:MM 24-hour time")
    .optional(),
  autoRolloverEnabled: z.boolean().optional(),
  syncEnabled: z.boolean().optional(),
  syncIntervalMinutes: z.number().int().min(5).max(1440).optional(),
  primaryModel: z.string().trim().min(1).max(100).optional(),
  fallbackModel: z.string().trim().max(100).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  accentColor: z.enum(["violet", "indigo", "cyan", "emerald"]).optional(),
  arenaMode: z
    .enum(["champions_arena", "tribal_chief", "the_chase", "captains_room"])
    .optional(),
  aiPersonality: z
    .enum(["tribal_chief", "the_chase", "the_captain", "the_manager"])
    .optional(),
  legendsCorner: z
    .enum(["tribal_chief", "chase_master", "captain", "all_three"])
    .optional(),
  dailyEntranceEnabled: z.boolean().optional(),
  gamificationEnabled: z.boolean().optional(),
  notifications: z
    .object({
      overdueAlerts: z.boolean().optional(),
      commitmentReminders: z.boolean().optional(),
      syncNotifications: z.boolean().optional(),
      rolloverSummary: z.boolean().optional(),
    })
    .optional(),
});

export const MemoryQueryRequestSchema = z.object({
  query: z.string().trim().min(2, "Please enter a question to search").max(500),
  limit: z.number().int().min(1).max(15).optional().default(6),
});

export const WeeklyReviewOutputSchema = z.object({
  summary: z.string().min(1),
  observations: z.array(z.string().min(1)).default([]),
  suggestedImprovements: z.array(z.string().min(1)).default([]),
});

/**
 * Gemini Structured JSON Output Schema using native @google/genai Type enum.
 * Passed as `responseSchema` with `responseMimeType: "application/json"`.
 */
const geminiExtractedTaskSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: "Concise, actionable task title grounded in the transcript.",
    },
    description: {
      type: Type.STRING,
      description:
        "Clear details of what needs to be done based strictly on the discussion.",
    },
    assignedPerson: {
      type: Type.STRING,
      nullable: true,
      description:
        "Name of the primary task owner ONLY if explicitly assigned or strongly inferred. Set to null if unassigned. Never assume someone is the owner merely because they were mentioned or involved.",
    },
    assignmentType: {
      type: Type.STRING,
      enum: ["explicit", "strongly_inferred", "suggested", "unclear", "unassigned"],
      description:
        "'explicit' if a single owner clearly committed or was directly assigned; 'strongly_inferred' if ownership is strongly implied by role/context but not explicitly confirmed; 'suggested' for recommended follow-ups; 'unclear' if ownership is ambiguous; 'unassigned' if no owner was named.",
    },
    assignmentConfidence: {
      type: Type.STRING,
      enum: ["high", "medium", "low"],
      description:
        "high ONLY if explicitly accepted or directly assigned by name; medium if strongly implied; low if ambiguous, unclear, or unassigned. NEVER increase confidence merely because a person's name appears in the discussion.",
    },
    involvedPeople: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Other people involved in completing, reviewing, or collaborating on the task (distinct from the primary task owner).",
    },
    priority: {
      type: Type.STRING,
      enum: ["urgent", "high", "medium", "low"],
      description:
        "Priority inferred strictly from urgency/impact discussed in the meeting.",
    },
    explicitDeadline: {
      type: Type.STRING,
      nullable: true,
      description:
        "due_date normalized to YYYY-MM-DD ONLY when a specific deadline is explicitly stated or clearly established in the meeting. Resolve relative deadlines (tomorrow, next Monday, by Friday) strictly from meetingDate, NEVER from today's date. If no deadline is mentioned, MUST be null.",
    },
    explicitDeadlineRaw: {
      type: Type.STRING,
      nullable: true,
      description:
        "Verbatim deadline phrasing from the transcript (e.g. 'tomorrow', 'next Monday', 'by Friday'), or null if no deadline was mentioned.",
    },
    sourceMeeting: {
      type: Type.STRING,
      description: "Title of the source meeting.",
    },
    supportingContext: {
      type: Type.STRING,
      description:
        "Verbatim or near-verbatim transcript quote supporting this task.",
    },
    status: {
      type: Type.STRING,
      enum: ["pending", "in_progress", "completed", "deferred"],
      description:
        "Initial task status; usually 'pending' unless stated as already in progress or completed.",
    },
    reasonForSuggestion: {
      type: Type.STRING,
      nullable: true,
      description:
        "For suggestedActions only: why this follow-up is suggested and needs confirmation. Otherwise null.",
    },
  },
  required: [
    "title",
    "description",
    "assignedPerson",
    "assignmentType",
    "assignmentConfidence",
    "involvedPeople",
    "priority",
    "explicitDeadline",
    "explicitDeadlineRaw",
    "sourceMeeting",
    "supportingContext",
    "status",
  ],
};

export const GEMINI_MEETING_ANALYSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    executiveSummary: {
      type: Type.STRING,
      description:
        "Concise 3-5 sentence executive summary capturing purpose, key outcomes, risks, and next steps.",
    },
    meetingObjective: {
      type: Type.STRING,
      description: "Primary objective of the meeting in 1 concise sentence.",
    },
    followUpReport: {
      type: Type.STRING,
      description:
        "Concise, shareable meeting follow-up report formatted cleanly in Markdown with sections for Summary, Key Decisions, Action Items, Blockers, Follow-Ups, and Open Questions.",
    },
    discussionPoints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
          speakers: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["topic", "summary", "keyTakeaways", "speakers"],
      },
    },
    decisions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          decision: { type: Type.STRING },
          rationale: { type: Type.STRING },
          status: { type: Type.STRING, enum: ["finalized", "pending_approval"] },
          ownerIfMentioned: { type: Type.STRING, nullable: true },
          supportingContext: { type: Type.STRING },
        },
        required: [
          "decision",
          "rationale",
          "status",
          "ownerIfMentioned",
          "supportingContext",
        ],
      },
    },
    blockers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          impact: { type: Type.STRING, enum: ["high", "medium", "low"] },
          ownerIfMentioned: { type: Type.STRING, nullable: true },
          supportingContext: { type: Type.STRING },
        },
        required: [
          "title",
          "description",
          "impact",
          "ownerIfMentioned",
          "supportingContext",
        ],
      },
    },
    myActionItems: {
      type: Type.ARRAY,
      description:
        "Explicitly committed action items assigned to the current user (matching userIdentity).",
      items: geminiExtractedTaskSchema,
    },
    otherActionItems: {
      type: Type.ARRAY,
      description:
        "Explicitly committed action items assigned to other named participants.",
      items: geminiExtractedTaskSchema,
    },
    suggestedActions: {
      type: Type.ARRAY,
      description:
        "Strongly inferred, implied, unconfirmed, or unassigned action items requiring human confirmation.",
      items: geminiExtractedTaskSchema,
    },
    followUps: {
      type: Type.ARRAY,
      description:
        "Promises made, future discussions, and expected deliverables discussed in the meeting.",
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING },
          ownerIfMentioned: { type: Type.STRING, nullable: true },
          expectedDeliverable: { type: Type.STRING },
          dueDateIfMentioned: { type: Type.STRING, nullable: true },
          supportingContext: { type: Type.STRING },
        },
        required: [
          "item",
          "ownerIfMentioned",
          "expectedDeliverable",
          "dueDateIfMentioned",
          "supportingContext",
        ],
      },
    },
    commitments: {
      type: Type.ARRAY,
      description:
        "Explicit personal commitments/promises made by the current user or named speakers (e.g. 'I will finish this tomorrow', 'I'll coordinate with Chandan'). NEVER include hypothetical statements, 'maybe', or suggestions.",
      items: {
        type: Type.OBJECT,
        properties: {
          commitment: { type: Type.STRING },
          owner: { type: Type.STRING },
          expectedDeadline: { type: Type.STRING, nullable: true },
          expectedDeadlineRaw: { type: Type.STRING, nullable: true },
          supportingContext: { type: Type.STRING },
          relatedTaskTitle: { type: Type.STRING, nullable: true },
        },
        required: [
          "commitment",
          "owner",
          "expectedDeadline",
          "expectedDeadlineRaw",
          "supportingContext",
          "relatedTaskTitle",
        ],
      },
    },
    unresolvedQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          context: { type: Type.STRING },
          raisedByIfMentioned: { type: Type.STRING, nullable: true },
        },
        required: ["question", "context", "raisedByIfMentioned"],
      },
    },
  },
  required: [
    "executiveSummary",
    "meetingObjective",
    "followUpReport",
    "discussionPoints",
    "decisions",
    "blockers",
    "myActionItems",
    "otherActionItems",
    "suggestedActions",
    "followUps",
    "commitments",
    "unresolvedQuestions",
  ],
};

export const GEMINI_WEEKLY_REVIEW_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description:
        "2-3 sentence grounded weekly execution summary referencing only the provided statistics.",
    },
    observations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "3-4 factual observations strictly supported by the provided weekly metrics. Never make unsupported productivity judgments.",
    },
    suggestedImprovements: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "2-3 concrete, actionable suggestions grounded in the observed carry-forward, overdue, or commitment metrics.",
    },
  },
  required: ["summary", "observations", "suggestedImprovements"],
};
