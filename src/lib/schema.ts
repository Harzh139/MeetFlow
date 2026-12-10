import { z } from "zod";
import { Type, type Schema } from "@google/genai";

export const AssignmentConfidenceSchema = z.enum(["high", "medium", "low"]);
export const TaskPrioritySchema = z.enum(["urgent", "high", "medium", "low"]);
export const TaskStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "deferred",
]);
export const TaskCategorySchema = z.enum(["mine", "other", "suggested"]);
export const BlockerImpactSchema = z.enum(["high", "medium", "low"]);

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

export const ExtractedTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  assignedPerson: z.string().nullable().default(null),
  assignmentConfidence: AssignmentConfidenceSchema.default("medium"),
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
  followUpReport: z.string().min(1),
  discussionPoints: z.array(DiscussionPointSchema).default([]),
  decisions: z.array(DecisionItemSchema).default([]),
  blockers: z.array(BlockerItemSchema).default([]),
  myActionItems: z.array(ExtractedTaskSchema).default([]),
  otherActionItems: z.array(ExtractedTaskSchema).default([]),
  suggestedActions: z.array(ExtractedTaskSchema).default([]),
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
  category: TaskCategorySchema.default("mine"),
  assignmentConfidence: AssignmentConfidenceSchema.default("medium"),
  priority: TaskPrioritySchema.default("medium"),
  explicitDeadline: IsoDateOrNullSchema.default(null),
  explicitDeadlineRaw: z.string().nullable().default(null),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  sourceMeeting: z.string().trim().min(1),
  supportingContext: z.string().trim().min(1),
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
  tasks: z.array(SaveMeetingTaskInputSchema).default([]),
});

export const UpdateTaskRequestSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  assignedPerson: z.string().trim().nullable().optional(),
  category: TaskCategorySchema.optional(),
  assignmentConfidence: AssignmentConfidenceSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  explicitDeadline: IsoDateOrNullSchema.optional(),
  explicitDeadlineRaw: z.string().nullable().optional(),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: TaskStatusSchema.optional(),
  confirmed: z.boolean().optional(),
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
        "Name of the explicitly assigned owner, or null if no owner was explicitly stated. Never invent an owner.",
    },
    assignmentConfidence: {
      type: Type.STRING,
      enum: ["high", "medium", "low"],
      description:
        "high if explicitly accepted/assigned by name; medium if implied by role/context; low if ambiguous or unassigned.",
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
        "Explicit deadline normalized to YYYY-MM-DD relative to meetingDate ONLY if explicitly mentioned. Otherwise null. Never invent deadlines.",
    },
    explicitDeadlineRaw: {
      type: Type.STRING,
      nullable: true,
      description:
        "Verbatim deadline phrasing from the transcript (e.g. 'by Friday afternoon'), or null if none.",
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
      description: "Initial task status; usually 'pending' unless stated as already in progress or completed.",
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
    "assignmentConfidence",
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
    followUpReport: {
      type: Type.STRING,
      description:
        "Concise, shareable meeting follow-up report formatted cleanly in Markdown with sections for Summary, Key Decisions, Action Items, Blockers, and Open Questions.",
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
          ownerIfMentioned: { type: Type.STRING, nullable: true },
          supportingContext: { type: Type.STRING },
        },
        required: [
          "decision",
          "rationale",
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
        "Implied or unconfirmed follow-up actions, unassigned tasks, or tentative ideas that require human confirmation before committing.",
      items: geminiExtractedTaskSchema,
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
    "followUpReport",
    "discussionPoints",
    "decisions",
    "blockers",
    "myActionItems",
    "otherActionItems",
    "suggestedActions",
    "unresolvedQuestions",
  ],
};
