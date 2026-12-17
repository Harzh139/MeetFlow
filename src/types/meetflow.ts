export type AssignmentConfidence = "high" | "medium" | "low";
export type AssignmentType =
  | "explicit"
  | "strongly_inferred"
  | "suggested"
  | "unclear"
  | "unassigned";
export type TaskPriority = "urgent" | "high" | "medium" | "low";
export type TaskStatus = "pending" | "in_progress" | "completed" | "deferred";
export type TaskCategory = "mine" | "other" | "suggested";
export type BlockerImpact = "high" | "medium" | "low";
export type DecisionStatus = "finalized" | "pending_approval";
export type CommitmentStatus = "open" | "completed" | "at_risk" | "dismissed";
export type MeetingProcessingStatus =
  | "pending_transcript"
  | "processing"
  | "processed"
  | "failed";
export type MeetingSourceProvider = "manual" | "wispr_flow";

export interface DiscussionPoint {
  topic: string;
  summary: string;
  keyTakeaways: string[];
  speakers: string[];
}

export interface DecisionItem {
  decision: string;
  rationale: string;
  status?: DecisionStatus;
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

export interface FollowUpItem {
  item: string;
  ownerIfMentioned: string | null;
  expectedDeliverable: string;
  dueDateIfMentioned: string | null;
  supportingContext: string;
}

export interface ExtractedCommitment {
  commitment: string;
  owner: string;
  expectedDeadline: string | null;
  expectedDeadlineRaw: string | null;
  supportingContext: string;
  relatedTaskTitle: string | null;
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
  meetingObjective?: string;
  followUpReport: string;
  discussionPoints: DiscussionPoint[];
  decisions: DecisionItem[];
  blockers: BlockerItem[];
  myActionItems: ExtractedTask[];
  otherActionItems: ExtractedTask[];
  suggestedActions: ExtractedTask[];
  followUps?: FollowUpItem[];
  commitments?: ExtractedCommitment[];
  unresolvedQuestions: UnresolvedQuestion[];
}

export interface RolloverEvent {
  fromDate: string;
  toDate: string;
  rolledAt: string;
}

export interface TaskHistoryEvent {
  id: string;
  taskId: string;
  eventType:
    | "created"
    | "updated"
    | "rolled_over"
    | "completed"
    | "reopened"
    | "confirmed";
  fromScheduledDate?: string | null;
  toScheduledDate?: string | null;
  details: string;
  createdAt: string;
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
  notes?: string;
  disableRollover?: boolean;
  fixedDate?: boolean;
  status: TaskStatus;
  carryForwardCount: number;
  rolloverHistory: RolloverEvent[];
  confirmed: boolean;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface CommitmentRecord {
  id: string;
  commitment: string;
  owner: string;
  sourceMeetingId: string | null;
  sourceMeeting: string;
  meetingDate: string;
  expectedDeadline: string | null;
  expectedDeadlineRaw: string | null;
  status: CommitmentStatus;
  relatedTaskId: string | null;
  supportingContext: string;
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
  externalMeetingId?: string | null;
  sourceProvider?: MeetingSourceProvider;
  processingStatus?: MeetingProcessingStatus;
  meetingEndedAt?: string | null;
  createdAt: string;
}

export interface SyncHistoryRecord {
  id: string;
  provider: "wispr_flow" | "wispr_flow_demo";
  status: "success" | "partial" | "failed";
  startedAt: string;
  completedAt: string;
  meetingsChecked: number;
  meetingsProcessed: number;
  meetingsPendingTranscript: number;
  meetingsSkippedDuplicate: number;
  tasksCreated: number;
  commitmentsCreated: number;
  errorMessage: string | null;
}

export interface NotificationPreferences {
  overdueAlerts: boolean;
  commitmentReminders: boolean;
  syncNotifications: boolean;
  rolloverSummary: boolean;
}

export type ThemePreference = "dark" | "light";
export type AccentPreference = "violet" | "indigo" | "cyan" | "emerald";
export type ArenaMode =
  | "champions_arena"
  | "tribal_chief"
  | "the_chase"
  | "captains_room";
export type ManagerPersonality =
  | "tribal_chief"
  | "the_chase"
  | "the_captain"
  | "the_manager";
export type LegendId = "tribal_chief" | "chase_master" | "captain";
export type LegendsCorner = LegendId | "all_three";

export interface LegendPerspective {
  legendId: LegendId;
  label: string;
  inspirationTheme: string;
  question: string;
  advice: string;
  actionFocus: string;
  groundedSignals: string[];
}

export interface LegendsAdviceResponse {
  generatedAt: string;
  modelUsed: string;
  isAiGenerated: boolean;
  disclaimer: string;
  perspectives: Record<LegendId, LegendPerspective>;
}
export type ArcadeGameId =
  | "snake"
  | "2048"
  | "tictactoe"
  | "minesweeper"
  | "reaction";

export type ArcadeSessionEndReason =
  | "paused"
  | "closed"
  | "limit_reached"
  | "replaced_by_tab"
  | "stale_timeout";

export interface ArcadeSessionRecord {
  id: string;
  gameId: ArcadeGameId;
  tabId: string;
  startedAt: string;
  lastHeartbeatAt: string;
  endedAt: string | null;
  endReason: ArcadeSessionEndReason | null;
}

export interface ArcadeScoreRecord {
  gameId: ArcadeGameId;
  bestScore: number;
  stats: Record<string, number>;
  updatedAt: string;
}

export interface ArcadeAllowanceStatus {
  maxSeconds: number;
  windowSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  isExhausted: boolean;
  nextAvailableInSeconds: number | null;
  nextMinuteInSeconds: number | null;
  activeSession: ArcadeSessionRecord | null;
  serverNow: string;
}

export interface UserSettings {
  userIdentity: string;
  timezone: string;
  dailyRolloverTime: string; // HH:MM in configured timezone
  autoRolloverEnabled: boolean;
  syncEnabled: boolean;
  syncIntervalMinutes: number;
  primaryModel: string;
  fallbackModel: string;
  theme?: ThemePreference;
  accentColor?: AccentPreference;
  arenaMode?: ArenaMode;
  aiPersonality?: ManagerPersonality;
  legendsCorner?: LegendsCorner;
  dailyEntranceEnabled?: boolean;
  gamificationEnabled?: boolean;
  notifications: NotificationPreferences;
  updatedAt: string;
}

export interface WisprConnectionPublicStatus {
  connected: boolean;
  mode: "oauth" | "disconnected";
  endpoint: string;
  accountLabel: string | null;
  connectedAt: string | null;
  expiresAt: string | null;
  scopes: string[];
  lastSyncAt: string | null;
  lastVerifiedAt: string | null;
  availableTools: string[];
  lastError: string | null;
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

export interface MemoryCitation {
  meetingId: string;
  meetingTitle: string;
  meetingDate: string;
  matchType: "decision" | "blocker" | "task" | "commitment" | "summary" | "transcript";
  excerpt: string;
  score: number;
}

export interface MemoryQueryResult {
  query: string;
  answer: string;
  citations: MemoryCitation[];
  matchedMeetingsCount: number;
  modelUsed: string;
  isMock: boolean;
}

export interface WeeklyInsightsMetrics {
  weekStart: string;
  weekEnd: string;
  today: string;
  timezone: string;
  tasksCompletedThisWeek: number;
  tasksCompletedTotal: number;
  tasksCreatedFromMeetingsThisWeek: number;
  tasksCreatedFromMeetingsTotal: number;
  tasksCarriedForwardActive: number;
  totalCarryForwardEvents: number;
  overdueTasksCount: number;
  pendingTasksCount: number;
  awaitingConfirmationCount: number;
  completionRatePercent: number;
  repeatedlyDelayedTasks: Array<{
    id: string;
    title: string;
    carryForwardCount: number;
    scheduledDate: string;
    explicitDeadline: string | null;
    sourceMeeting: string;
  }>;
  outstandingCommitmentsCount: number;
  approachingCommitmentsCount: number;
  meetingsThisWeek: number;
  avgTasksPerMeeting: number;
  workloadByPriority: Record<TaskPriority, number>;
  dailyCompletions: Array<{ date: string; completed: number; created: number }>;
}

export interface WeeklyAiReview {
  summary: string;
  observations: string[];
  suggestedImprovements: string[];
  modelUsed: string;
  isMock: boolean;
  generatedAt: string;
}

export interface SystemStatus {
  configuredModel: string;
  fallbackModel: string | null;
  hasGeminiApiKey: boolean;
  mockModeEnabled: boolean;
  storageBackend: "supabase" | "local-json";
  today: string;
  timezone: string;
  wisprConnected: boolean;
}
