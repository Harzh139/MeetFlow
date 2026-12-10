export type AssignmentConfidence = "high" | "medium" | "low";
export type AssignmentType = "explicit" | "unclear" | "unassigned";
export type TaskPriority = "urgent" | "high" | "medium" | "low";
export type TaskStatus = "pending" | "in_progress" | "completed" | "deferred";
export type TaskCategory = "mine" | "other" | "suggested";
export type BlockerImpact = "high" | "medium" | "low";

export interface DiscussionPoint {
  topic: string;
  summary: string;
  keyTakeaways: string[];
  speakers: string[];
}

export interface DecisionItem {
  decision: string;
  rationale: string;
  ownerIfMentioned: string | null;
  supportingContext: string;
}

export interface BlockerItem {
  title: string;
  description: string;
  impact: BlockerImpact;
  ownerIfMentioned: string | null;
  supportingContext: string;
}

export interface UnresolvedQuestion {
  question: string;
  context: string;
  raisedByIfMentioned: string | null;
}

export interface ExtractedTask {
  title: string;
  description: string;
  assignedPerson: string | null;
  assignmentType: AssignmentType;
  assignmentConfidence: AssignmentConfidence;
  involvedPeople: string[];
  priority: TaskPriority;
  explicitDeadline: string | null;
  explicitDeadlineRaw: string | null;
  sourceMeeting: string;
  supportingContext: string;
  status: TaskStatus;
  reasonForSuggestion?: string | null;
}

export interface MeetingAnalysis {
  executiveSummary: string;
  followUpReport: string;
  discussionPoints: DiscussionPoint[];
  decisions: DecisionItem[];
  blockers: BlockerItem[];
  myActionItems: ExtractedTask[];
  otherActionItems: ExtractedTask[];
  suggestedActions: ExtractedTask[];
  unresolvedQuestions: UnresolvedQuestion[];
}

export interface RolloverEvent {
  fromDate: string;
  toDate: string;
  rolledAt: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  assignedPerson: string | null;
  assignmentType: AssignmentType;
  involvedPeople: string[];
  category: TaskCategory;
  assignmentConfidence: AssignmentConfidence;
  priority: TaskPriority;
  explicitDeadline: string | null;
  explicitDeadlineRaw: string | null;
  scheduledDate: string;
  sourceMeetingId: string | null;
  sourceMeeting: string;
  supportingContext: string;
  status: TaskStatus;
  carryForwardCount: number;
  rolloverHistory: RolloverEvent[];
  confirmed: boolean;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface MeetingRecord {
  id: string;
  title: string;
  meetingDate: string;
  participants: string[];
  userIdentity: string;
  transcript: string;
  analysis: MeetingAnalysis;
  modelUsed: string;
  isMock: boolean;
  createdAt: string;
}

export interface DuplicateMatch {
  existingTaskId: string;
  existingTaskTitle: string;
  existingAssignee: string | null;
  existingSourceMeeting: string;
  similarity: number;
  reason: string;
}

export interface ReviewDraftTask extends ExtractedTask {
  draftId: string;
  category: TaskCategory;
  scheduledDate: string;
  selected: boolean;
  confirmed: boolean;
  duplicateMatch: DuplicateMatch | null;
}

export interface AnalysisAttempt {
  model: string;
  attempt: number;
  outcome: "success" | "transient_error" | "fatal_error" | "invalid_response";
  status: number | null;
  message: string | null;
}

export interface AnalyzeResponsePayload {
  analysis: MeetingAnalysis;
  modelUsed: string;
  configuredModel: string;
  fallbackModel: string | null;
  fallbackUsed: boolean;
  attempts: AnalysisAttempt[];
  isMock: boolean;
  mockReason?: string;
  analyzedAt: string;
}

export interface SystemStatus {
  configuredModel: string;
  fallbackModel: string | null;
  hasGeminiApiKey: boolean;
  mockModeEnabled: boolean;
  storageBackend: "supabase" | "local-json";
  today: string;
}
