import { promises as fs } from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AssistantMessageRecord,
} from "@/types/assistant";
import type {
  ArcadeAllowanceStatus,
  ArcadeGameId,
  ArcadeScoreRecord,
  ArcadeSessionEndReason,
  ArcadeSessionRecord,
  CommitmentRecord,
  MeetingRecord,
  RolloverEvent,
  SyncHistoryRecord,
  TaskHistoryEvent,
  TaskRecord,
  UserSettings,
} from "@/types/meetflow";
import {
  ARCADE_WINDOW_MS,
  computeArcadeAllowance,
  resolveStaleSessions,
} from "@/lib/arcade-time";
import { computeTaskFingerprint, findDuplicateTask } from "@/lib/dedup";
import {
  applyDailyRollover,
  DEFAULT_TIMEZONE,
  getTodayDateString,
} from "@/lib/rollover";
import { createInitialSeedData } from "@/lib/sample-data";
import {
  getConfiguredFallbackModel,
  getConfiguredGeminiModel,
} from "@/lib/gemini";
import type {
  WisprOAuthPendingState,
  WisprStoredTokens,
} from "@/lib/wispr-mcp";

interface LocalDatabase {
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
  commitments: CommitmentRecord[];
  taskHistory: TaskHistoryEvent[];
  syncHistory: SyncHistoryRecord[];
  userSettings: UserSettings;
  wisprTokens: WisprStoredTokens | null;
  wisprPendingStates: WisprOAuthPendingState[];
  arcadeSessions: ArcadeSessionRecord[];
  arcadeScores: ArcadeScoreRecord[];
  assistantMessages: AssistantMessageRecord[];
}

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.cwd().startsWith("/var/task")
);
const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), "meetflow-data")
  : path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "meetflow-db.json");

export function createDefaultSettings(): UserSettings {
  return {
    userIdentity: "Harsh",
    timezone: DEFAULT_TIMEZONE,
    dailyRolloverTime: "09:00",
    autoRolloverEnabled: true,
    syncEnabled: true,
    syncIntervalMinutes: 15,
    primaryModel: getConfiguredGeminiModel(),
    fallbackModel: getConfiguredFallbackModel() ?? "",
    theme: "dark",
    accentColor: "violet",
    arenaMode: "champions_arena",
    aiPersonality: "the_manager",
    legendsCorner: "all_three",
    dailyEntranceEnabled: true,
    gamificationEnabled: true,
    notifications: {
      overdueAlerts: true,
      commitmentReminders: true,
      syncNotifications: true,
      rolloverSummary: true,
    },
    updatedAt: new Date().toISOString(),
  };
}

function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

export function getStorageBackend(): "supabase" | "local-json" {
  return getSupabaseClient() ? "supabase" : "local-json";
}

function normalizeStoredTask(task: TaskRecord): TaskRecord {
  return {
    ...task,
    assignmentType:
      task.assignmentType ?? (task.assignedPerson ? "explicit" : "unassigned"),
    involvedPeople: Array.isArray(task.involvedPeople)
      ? task.involvedPeople
      : [],
    notes: typeof task.notes === "string" ? task.notes : "",
    disableRollover: Boolean(task.disableRollover ?? false),
    fixedDate: Boolean(task.fixedDate ?? false),
  };
}

function normalizeStoredMeeting(meeting: MeetingRecord): MeetingRecord {
  return {
    ...meeting,
    sourceProvider: meeting.sourceProvider ?? "manual",
    processingStatus: meeting.processingStatus ?? "processed",
    externalMeetingId: meeting.externalMeetingId ?? null,
    meetingEndedAt: meeting.meetingEndedAt ?? null,
  };
}

async function readLocalDb(): Promise<LocalDatabase> {
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const defaults = createDefaultSettings();
    return {
      meetings: Array.isArray(parsed.meetings)
        ? parsed.meetings.map(normalizeStoredMeeting)
        : [],
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks.map(normalizeStoredTask)
        : [],
      commitments: Array.isArray(parsed.commitments) ? parsed.commitments : [],
      taskHistory: Array.isArray(parsed.taskHistory) ? parsed.taskHistory : [],
      syncHistory: Array.isArray(parsed.syncHistory) ? parsed.syncHistory : [],
      userSettings: parsed.userSettings
        ? {
            ...defaults,
            ...parsed.userSettings,
            notifications: {
              ...defaults.notifications,
              ...(parsed.userSettings.notifications ?? {}),
            },
          }
        : defaults,
      wisprTokens: parsed.wisprTokens ?? null,
      wisprPendingStates: Array.isArray(parsed.wisprPendingStates)
        ? parsed.wisprPendingStates
        : [],
      arcadeSessions: Array.isArray(parsed.arcadeSessions)
        ? parsed.arcadeSessions
        : [],
      arcadeScores: Array.isArray(parsed.arcadeScores)
        ? parsed.arcadeScores
        : [],
      assistantMessages: Array.isArray(parsed.assistantMessages)
        ? parsed.assistantMessages
        : [],
    };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const seed = createInitialSeedData();
      const initial: LocalDatabase = {
        meetings: seed.meetings.map(normalizeStoredMeeting),
        tasks: seed.tasks.map(normalizeStoredTask),
        commitments: [],
        taskHistory: [],
        syncHistory: [],
        userSettings: createDefaultSettings(),
        wisprTokens: null,
        wisprPendingStates: [],
        arcadeSessions: [],
        arcadeScores: [],
        assistantMessages: [],
      };
      await writeLocalDb(initial);
      return initial;
    }
    throw err;
  }
}

async function writeLocalDb(db: LocalDatabase): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(db, null, 2), "utf-8");
  await fs.rename(tempFile, DB_FILE);
}

// ---------------------------------------------------------------------------
// Supabase Row Mappers
// ---------------------------------------------------------------------------

function mapSupabaseTaskRow(row: Record<string, unknown>): TaskRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    assignedPerson: row.assigned_person ? String(row.assigned_person) : null,
    assignmentType:
      (row.assignment_type as TaskRecord["assignmentType"] | undefined) ??
      (row.assigned_person ? "explicit" : "unassigned"),
    involvedPeople: Array.isArray(row.involved_people)
      ? (row.involved_people as string[])
      : [],
    category: row.category as TaskRecord["category"],
    assignmentConfidence:
      row.assignment_confidence as TaskRecord["assignmentConfidence"],
    priority: row.priority as TaskRecord["priority"],
    explicitDeadline: row.explicit_deadline
      ? String(row.explicit_deadline)
      : null,
    explicitDeadlineRaw: row.explicit_deadline_raw
      ? String(row.explicit_deadline_raw)
      : null,
    scheduledDate: String(row.scheduled_date),
    sourceMeetingId: row.source_meeting_id
      ? String(row.source_meeting_id)
      : null,
    sourceMeeting: String(row.source_meeting),
    supportingContext: String(row.supporting_context),
    notes: typeof row.notes === "string" ? row.notes : "",
    disableRollover: Boolean(row.disable_rollover ?? false),
    fixedDate: Boolean(row.fixed_date ?? false),
    status: row.status as TaskRecord["status"],
    carryForwardCount: Number(row.carry_forward_count ?? 0),
    rolloverHistory: Array.isArray(row.rollover_history)
      ? (row.rollover_history as RolloverEvent[])
      : [],
    confirmed: Boolean(row.confirmed ?? true),
    fingerprint: String(row.fingerprint ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

function mapTaskToSupabaseRow(task: TaskRecord): Record<string, unknown> {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    assigned_person: task.assignedPerson,
    assignment_type: task.assignmentType,
    involved_people: task.involvedPeople,
    category: task.category,
    assignment_confidence: task.assignmentConfidence,
    priority: task.priority,
    explicit_deadline: task.explicitDeadline,
    explicit_deadline_raw: task.explicitDeadlineRaw,
    scheduled_date: task.scheduledDate,
    source_meeting_id: task.sourceMeetingId,
    source_meeting: task.sourceMeeting,
    supporting_context: task.supportingContext,
    notes: task.notes ?? "",
    disable_rollover: Boolean(task.disableRollover),
    fixed_date: Boolean(task.fixedDate),
    status: task.status,
    carry_forward_count: task.carryForwardCount,
    rollover_history: task.rolloverHistory,
    confirmed: task.confirmed,
    fingerprint: task.fingerprint,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    completed_at: task.completedAt,
  };
}

function mapSupabaseMeetingRow(row: Record<string, unknown>): MeetingRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    meetingDate: String(row.meeting_date),
    participants: Array.isArray(row.participants)
      ? (row.participants as string[])
      : [],
    userIdentity: String(row.user_identity),
    transcript: String(row.transcript),
    analysis: row.analysis as MeetingRecord["analysis"],
    modelUsed: String(row.model_used),
    isMock: Boolean(row.is_mock),
    externalMeetingId: row.external_meeting_id
      ? String(row.external_meeting_id)
      : null,
    sourceProvider:
      (row.source_provider as MeetingRecord["sourceProvider"]) ?? "manual",
    processingStatus:
      (row.processing_status as MeetingRecord["processingStatus"]) ?? "processed",
    meetingEndedAt: row.meeting_ended_at ? String(row.meeting_ended_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapSupabaseCommitmentRow(row: Record<string, unknown>): CommitmentRecord {
  return {
    id: String(row.id),
    commitment: String(row.commitment),
    owner: String(row.owner),
    sourceMeetingId: row.source_meeting_id ? String(row.source_meeting_id) : null,
    sourceMeeting: String(row.source_meeting),
    meetingDate: String(row.meeting_date),
    expectedDeadline: row.expected_deadline ? String(row.expected_deadline) : null,
    expectedDeadlineRaw: row.expected_deadline_raw
      ? String(row.expected_deadline_raw)
      : null,
    status: row.status as CommitmentRecord["status"],
    relatedTaskId: row.related_task_id ? String(row.related_task_id) : null,
    supportingContext: String(row.supporting_context),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

function mapCommitmentToSupabaseRow(c: CommitmentRecord): Record<string, unknown> {
  return {
    id: c.id,
    commitment: c.commitment,
    owner: c.owner,
    source_meeting_id: c.sourceMeetingId,
    source_meeting: c.sourceMeeting,
    meeting_date: c.meetingDate,
    expected_deadline: c.expectedDeadline,
    expected_deadline_raw: c.expectedDeadlineRaw,
    status: c.status,
    related_task_id: c.relatedTaskId,
    supporting_context: c.supportingContext,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    completed_at: c.completedAt,
  };
}

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export async function listMeetings(): Promise<MeetingRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("meetings")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Supabase listMeetings failed: ${error.message}`);
    return (data ?? []).map((row) =>
      mapSupabaseMeetingRow(row as Record<string, unknown>)
    );
  }

  const db = await readLocalDb();
  return [...db.meetings].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function getMeetingById(id: string): Promise<MeetingRecord | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("meetings")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Supabase getMeetingById failed: ${error.message}`);
    return data ? mapSupabaseMeetingRow(data as Record<string, unknown>) : null;
  }

  const db = await readLocalDb();
  return db.meetings.find((m) => m.id === id) ?? null;
}

export async function findMeetingByExternalId(
  externalMeetingId: string,
  sourceProvider: "wispr_flow" | "manual" = "wispr_flow"
): Promise<MeetingRecord | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("meetings")
      .select("*")
      .eq("external_meeting_id", externalMeetingId)
      .eq("source_provider", sourceProvider)
      .maybeSingle();
    if (error) {
      throw new Error(`Supabase findMeetingByExternalId failed: ${error.message}`);
    }
    return data ? mapSupabaseMeetingRow(data as Record<string, unknown>) : null;
  }

  const db = await readLocalDb();
  return (
    db.meetings.find(
      (m) =>
        m.externalMeetingId === externalMeetingId &&
        (m.sourceProvider ?? "manual") === sourceProvider
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export async function listTasks(): Promise<TaskRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Supabase listTasks failed: ${error.message}`);
    return (data ?? []).map((row) =>
      mapSupabaseTaskRow(row as Record<string, unknown>)
    );
  }

  const db = await readLocalDb();
  return [...db.tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface CreateTaskInput {
  title: string;
  description: string;
  assignedPerson: string | null;
  assignmentType?: TaskRecord["assignmentType"];
  involvedPeople?: string[];
  category: TaskRecord["category"];
  assignmentConfidence: TaskRecord["assignmentConfidence"];
  priority: TaskRecord["priority"];
  explicitDeadline: string | null;
  explicitDeadlineRaw: string | null;
  scheduledDate?: string;
  sourceMeetingId: string | null;
  sourceMeeting: string;
  supportingContext: string;
  notes?: string;
  disableRollover?: boolean;
  fixedDate?: boolean;
  status: TaskRecord["status"];
  confirmed: boolean;
  allowDuplicate?: boolean;
}

export async function saveMeetingWithTasks(params: {
  meeting: Omit<MeetingRecord, "id" | "createdAt">;
  tasks: Omit<CreateTaskInput, "sourceMeetingId">[];
  pagesFetched?: number;
}): Promise<{
  meeting: MeetingRecord;
  createdTasks: TaskRecord[];
  createdCommitments: CommitmentRecord[];
  skippedDuplicates: Array<{
    title: string;
    existingTaskTitle: string;
    reason: string;
  }>;
}> {
  const settings = await getUserSettings();
  const nowIso = new Date().toISOString();
  const today = getTodayDateString(new Date(), settings.timezone);
  const meetingId = crypto.randomUUID();

  const newMeeting: MeetingRecord = {
    ...params.meeting,
    id: meetingId,
    sourceProvider: params.meeting.sourceProvider ?? "manual",
    processingStatus: params.meeting.processingStatus ?? "processed",
    externalMeetingId: params.meeting.externalMeetingId ?? null,
    meetingEndedAt: params.meeting.meetingEndedAt ?? null,
    createdAt: nowIso,
  };

  const existingTasks = await listTasks();
  const workingSet = [...existingTasks];
  const createdTasks: TaskRecord[] = [];
  const historyEvents: TaskHistoryEvent[] = [];
  const skippedDuplicates: Array<{
    title: string;
    existingTaskTitle: string;
    reason: string;
  }> = [];

  for (const input of params.tasks) {
    if (!input.allowDuplicate) {
      const duplicate = findDuplicateTask(
        {
          title: input.title,
          description: input.description,
          assignedPerson: input.assignedPerson,
        },
        workingSet
      );
      if (duplicate) {
        skippedDuplicates.push({
          title: input.title,
          existingTaskTitle: duplicate.existingTaskTitle,
          reason: duplicate.reason,
        });
        continue;
      }
    }

    const assignmentType =
      input.assignmentType ?? (input.assignedPerson ? "explicit" : "unassigned");
    const newTask: TaskRecord = {
      id: crypto.randomUUID(),
      title: input.title,
      description: input.description,
      assignedPerson: input.assignedPerson,
      assignmentType,
      involvedPeople: input.involvedPeople ?? [],
      category: input.category,
      assignmentConfidence: input.assignmentConfidence,
      priority: input.priority,
      explicitDeadline: input.explicitDeadline,
      explicitDeadlineRaw: input.explicitDeadlineRaw,
      scheduledDate: input.scheduledDate || today,
      sourceMeetingId: meetingId,
      sourceMeeting: input.sourceMeeting || newMeeting.title,
      supportingContext: input.supportingContext,
      notes: input.notes ?? "",
      disableRollover: Boolean(input.disableRollover ?? false),
      fixedDate: Boolean(input.fixedDate ?? false),
      status: input.status,
      carryForwardCount: 0,
      rolloverHistory: [],
      confirmed: input.confirmed,
      fingerprint: computeTaskFingerprint(input.title, input.assignedPerson),
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: input.status === "completed" ? nowIso : null,
    };

    createdTasks.push(newTask);
    workingSet.push(newTask);
    historyEvents.push({
      id: crypto.randomUUID(),
      taskId: newTask.id,
      eventType: "created",
      toScheduledDate: newTask.scheduledDate,
      details: `Created from meeting "${newMeeting.title}"`,
      createdAt: nowIso,
    });
  }

  // Create CommitmentRecords from extracted analysis.commitments
  const createdCommitments: CommitmentRecord[] = [];
  for (const rawCommitment of newMeeting.analysis.commitments ?? []) {
    const matchedTask = createdTasks.find(
      (t) =>
        rawCommitment.relatedTaskTitle &&
        t.title.toLowerCase().includes(rawCommitment.relatedTaskTitle.toLowerCase().slice(0, 24))
    );
    createdCommitments.push({
      id: crypto.randomUUID(),
      commitment: rawCommitment.commitment,
      owner: rawCommitment.owner,
      sourceMeetingId: meetingId,
      sourceMeeting: newMeeting.title,
      meetingDate: newMeeting.meetingDate,
      expectedDeadline: rawCommitment.expectedDeadline,
      expectedDeadlineRaw: rawCommitment.expectedDeadlineRaw,
      status: "open",
      relatedTaskId: matchedTask?.id ?? null,
      supportingContext: rawCommitment.supportingContext,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    });
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error: meetingErr } = await supabase.from("meetings").insert({
      id: newMeeting.id,
      title: newMeeting.title,
      meeting_date: newMeeting.meetingDate,
      participants: newMeeting.participants,
      user_identity: newMeeting.userIdentity,
      transcript: newMeeting.transcript,
      analysis: newMeeting.analysis,
      model_used: newMeeting.modelUsed,
      is_mock: newMeeting.isMock,
      external_meeting_id: newMeeting.externalMeetingId,
      source_provider: newMeeting.sourceProvider,
      processing_status: newMeeting.processingStatus,
      meeting_ended_at: newMeeting.meetingEndedAt,
      created_at: newMeeting.createdAt,
    });
    if (meetingErr) {
      throw new Error(`Supabase insert meeting failed: ${meetingErr.message}`);
    }

    // Best-effort populate normalized tables (meeting_transcripts, meeting_summaries, meeting_decisions)
    await supabase
      .from("meeting_transcripts")
      .insert({
        meeting_id: newMeeting.id,
        raw_transcript: newMeeting.transcript,
        word_count: newMeeting.transcript.split(/\s+/).filter(Boolean).length,
        pages_fetched: params.pagesFetched ?? 1,
        source_provider: newMeeting.sourceProvider ?? "manual",
      })
      .then(() => {}, () => {});

    await supabase
      .from("meeting_summaries")
      .insert({
        meeting_id: newMeeting.id,
        executive_summary: newMeeting.analysis.executiveSummary,
        meeting_objective: newMeeting.analysis.meetingObjective ?? "",
        follow_up_report: newMeeting.analysis.followUpReport,
        discussion_points: newMeeting.analysis.discussionPoints,
        blockers: newMeeting.analysis.blockers,
        follow_ups: newMeeting.analysis.followUps ?? [],
        unresolved_questions: newMeeting.analysis.unresolvedQuestions,
        model_used: newMeeting.modelUsed,
      })
      .then(() => {}, () => {});

    if (newMeeting.analysis.decisions.length > 0) {
      await supabase
        .from("meeting_decisions")
        .insert(
          newMeeting.analysis.decisions.map((d) => ({
            meeting_id: newMeeting.id,
            decision: d.decision,
            rationale: d.rationale,
            status: d.status ?? "finalized",
            owner_if_mentioned: d.ownerIfMentioned,
            supporting_context: d.supportingContext,
          }))
        )
        .then(() => {}, () => {});
    }

    if (createdTasks.length > 0) {
      const { error: taskErr } = await supabase
        .from("tasks")
        .insert(createdTasks.map(mapTaskToSupabaseRow));
      if (taskErr) {
        throw new Error(`Supabase insert tasks failed: ${taskErr.message}`);
      }
      await supabase
        .from("task_history")
        .insert(
          historyEvents.map((e) => ({
            id: e.id,
            task_id: e.taskId,
            event_type: e.eventType,
            from_scheduled_date: e.fromScheduledDate ?? null,
            to_scheduled_date: e.toScheduledDate ?? null,
            details: e.details,
            created_at: e.createdAt,
          }))
        )
        .then(() => {}, () => {});
    }

    if (createdCommitments.length > 0) {
      await supabase
        .from("commitments")
        .insert(createdCommitments.map(mapCommitmentToSupabaseRow))
        .then(() => {}, () => {});
    }
  } else {
    const db = await readLocalDb();
    db.meetings.unshift(newMeeting);
    db.tasks.unshift(...createdTasks);
    db.commitments.unshift(...createdCommitments);
    db.taskHistory.unshift(...historyEvents);
    await writeLocalDb(db);
  }

  return {
    meeting: newMeeting,
    createdTasks,
    createdCommitments,
    skippedDuplicates,
  };
}

export async function createSingleTask(
  input: CreateTaskInput
): Promise<{
  task?: TaskRecord;
  duplicate?: { existingTaskTitle: string; reason: string };
}> {
  const existingTasks = await listTasks();
  const settings = await getUserSettings();

  if (!input.allowDuplicate) {
    const dup = findDuplicateTask(
      {
        title: input.title,
        description: input.description,
        assignedPerson: input.assignedPerson,
      },
      existingTasks
    );
    if (dup) {
      return {
        duplicate: {
          existingTaskTitle: dup.existingTaskTitle,
          reason: dup.reason,
        },
      };
    }
  }

  const nowIso = new Date().toISOString();
  const newTask: TaskRecord = {
    id: crypto.randomUUID(),
    title: input.title,
    description: input.description,
    assignedPerson: input.assignedPerson,
    assignmentType:
      input.assignmentType ?? (input.assignedPerson ? "explicit" : "unassigned"),
    involvedPeople: input.involvedPeople ?? [],
    category: input.category,
    assignmentConfidence: input.assignmentConfidence,
    priority: input.priority,
    explicitDeadline: input.explicitDeadline,
    explicitDeadlineRaw: input.explicitDeadlineRaw,
    scheduledDate:
      input.scheduledDate || getTodayDateString(new Date(), settings.timezone),
    sourceMeetingId: input.sourceMeetingId,
    sourceMeeting: input.sourceMeeting,
    supportingContext: input.supportingContext,
    notes: input.notes ?? "",
    disableRollover: Boolean(input.disableRollover ?? false),
    fixedDate: Boolean(input.fixedDate ?? false),
    status: input.status,
    carryForwardCount: 0,
    rolloverHistory: [],
    confirmed: input.confirmed,
    fingerprint: computeTaskFingerprint(input.title, input.assignedPerson),
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: input.status === "completed" ? nowIso : null,
  };

  const historyEvent: TaskHistoryEvent = {
    id: crypto.randomUUID(),
    taskId: newTask.id,
    eventType: "created",
    toScheduledDate: newTask.scheduledDate,
    details: `Task created (${newTask.sourceMeeting})`,
    createdAt: nowIso,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("tasks")
      .insert(mapTaskToSupabaseRow(newTask));
    if (error) throw new Error(`Supabase createTask failed: ${error.message}`);
    await supabase
      .from("task_history")
      .insert({
        id: historyEvent.id,
        task_id: historyEvent.taskId,
        event_type: historyEvent.eventType,
        to_scheduled_date: historyEvent.toScheduledDate,
        details: historyEvent.details,
        created_at: historyEvent.createdAt,
      })
      .then(() => {}, () => {});
  } else {
    const db = await readLocalDb();
    db.tasks.unshift(newTask);
    db.taskHistory.unshift(historyEvent);
    await writeLocalDb(db);
  }

  return { task: newTask };
}

export async function updateTaskById(
  id: string,
  patch: Partial<
    Pick<
      TaskRecord,
      | "title"
      | "description"
      | "assignedPerson"
      | "assignmentType"
      | "involvedPeople"
      | "category"
      | "assignmentConfidence"
      | "priority"
      | "explicitDeadline"
      | "explicitDeadlineRaw"
      | "scheduledDate"
      | "notes"
      | "disableRollover"
      | "fixedDate"
      | "status"
      | "confirmed"
    >
  >
): Promise<TaskRecord | null> {
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  const buildUpdated = (current: TaskRecord): {
    updated: TaskRecord;
    history: TaskHistoryEvent;
  } => {
    const updated: TaskRecord = {
      ...current,
      ...patch,
      fingerprint: computeTaskFingerprint(
        patch.title ?? current.title,
        patch.assignedPerson !== undefined
          ? patch.assignedPerson
          : current.assignedPerson
      ),
      updatedAt: nowIso,
      completedAt:
        patch.status === "completed"
          ? current.completedAt ?? nowIso
          : patch.status
            ? null
            : current.completedAt,
    };

    const eventType: TaskHistoryEvent["eventType"] =
      patch.status === "completed" && current.status !== "completed"
        ? "completed"
        : patch.status && patch.status !== "completed" && current.status === "completed"
          ? "reopened"
          : patch.confirmed === true && !current.confirmed
            ? "confirmed"
            : "updated";

    const history: TaskHistoryEvent = {
      id: crypto.randomUUID(),
      taskId: id,
      eventType,
      fromScheduledDate:
        patch.scheduledDate && patch.scheduledDate !== current.scheduledDate
          ? current.scheduledDate
          : null,
      toScheduledDate:
        patch.scheduledDate && patch.scheduledDate !== current.scheduledDate
          ? patch.scheduledDate
          : null,
      details: `Task ${eventType}`,
      createdAt: nowIso,
    };

    return { updated, history };
  };

  if (supabase) {
    const { data: existingRow, error: fetchErr } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (fetchErr)
      throw new Error(`Supabase fetch task failed: ${fetchErr.message}`);
    if (!existingRow) return null;

    const current = mapSupabaseTaskRow(existingRow as Record<string, unknown>);
    const { updated, history } = buildUpdated(current);

    const { error: updateErr } = await supabase
      .from("tasks")
      .update(mapTaskToSupabaseRow(updated))
      .eq("id", id);
    if (updateErr)
      throw new Error(`Supabase updateTask failed: ${updateErr.message}`);
    await supabase
      .from("task_history")
      .insert({
        id: history.id,
        task_id: history.taskId,
        event_type: history.eventType,
        from_scheduled_date: history.fromScheduledDate,
        to_scheduled_date: history.toScheduledDate,
        details: history.details,
        created_at: history.createdAt,
      })
      .then(() => {}, () => {});
    return updated;
  }

  const db = await readLocalDb();
  const index = db.tasks.findIndex((t) => t.id === id);
  if (index === -1) return null;

  const { updated, history } = buildUpdated(db.tasks[index]);
  db.tasks[index] = updated;
  db.taskHistory.unshift(history);
  await writeLocalDb(db);
  return updated;
}

export async function deleteTaskById(id: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) throw new Error(`Supabase deleteTask failed: ${error.message}`);
    return true;
  }

  const db = await readLocalDb();
  const before = db.tasks.length;
  db.tasks = db.tasks.filter((t) => t.id !== id);
  if (db.tasks.length === before) return false;
  await writeLocalDb(db);
  return true;
}

export async function deleteMeetingById(id: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("meetings").delete().eq("id", id);
    if (error) throw new Error(`Supabase deleteMeeting failed: ${error.message}`);
    return true;
  }

  const db = await readLocalDb();
  const before = db.meetings.length;
  db.meetings = db.meetings.filter((m) => m.id !== id);
  if (db.meetings.length === before) return false;
  await writeLocalDb(db);
  return true;
}

export async function runPersistedDailyRollover(
  targetDate?: string,
  options?: { ensureWorkingDayTarget?: boolean }
): Promise<{
  rolledCount: number;
  rolledTaskIds: string[];
  targetDate: string;
  tasks: TaskRecord[];
}> {
  const settings = await getUserSettings();
  const resolvedTarget =
    targetDate || getTodayDateString(new Date(), settings.timezone);
  const nowIso = new Date().toISOString();
  const tasks = await listTasks();
  const prevById = new Map(tasks.map((t) => [t.id, t]));
  const result = applyDailyRollover(tasks, resolvedTarget, nowIso, options);

  if (result.rolledTaskIds.length > 0) {
    const historyEvents: TaskHistoryEvent[] = result.rolledTaskIds.map((id) => ({
      id: crypto.randomUUID(),
      taskId: id,
      eventType: "rolled_over",
      fromScheduledDate: prevById.get(id)?.scheduledDate ?? null,
      toScheduledDate: result.targetDate,
      details: `Rolled forward to ${result.targetDate} (explicit deadline preserved)`,
      createdAt: nowIso,
    }));

    const supabase = getSupabaseClient();
    if (supabase) {
      const rolledSet = new Set(result.rolledTaskIds);
      const changed = result.updatedTasks.filter((t) => rolledSet.has(t.id));
      for (const task of changed) {
        const { error } = await supabase
          .from("tasks")
          .update(mapTaskToSupabaseRow(task))
          .eq("id", task.id);
        if (error) {
          throw new Error(`Supabase rollover update failed: ${error.message}`);
        }
      }
      await supabase
        .from("task_history")
        .insert(
          historyEvents.map((e) => ({
            id: e.id,
            task_id: e.taskId,
            event_type: e.eventType,
            from_scheduled_date: e.fromScheduledDate,
            to_scheduled_date: e.toScheduledDate,
            details: e.details,
            created_at: e.createdAt,
          }))
        )
        .then(() => {}, () => {});
    } else {
      const db = await readLocalDb();
      db.tasks = result.updatedTasks;
      db.taskHistory.unshift(...historyEvents);
      await writeLocalDb(db);
    }
  }

  return {
    rolledCount: result.rolledTaskIds.length,
    rolledTaskIds: result.rolledTaskIds,
    targetDate: result.targetDate,
    tasks: result.updatedTasks,
  };
}

// ---------------------------------------------------------------------------
// Commitments
// ---------------------------------------------------------------------------

export async function listCommitments(): Promise<CommitmentRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("commitments")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(`Supabase listCommitments failed: ${error.message}`);
    }
    return (data ?? []).map((row) =>
      mapSupabaseCommitmentRow(row as Record<string, unknown>)
    );
  }

  const db = await readLocalDb();
  return [...db.commitments].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function createCommitment(
  input: Omit<CommitmentRecord, "id" | "createdAt" | "updatedAt" | "completedAt">
): Promise<CommitmentRecord> {
  const nowIso = new Date().toISOString();
  const record: CommitmentRecord = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: input.status === "completed" ? nowIso : null,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("commitments")
      .insert(mapCommitmentToSupabaseRow(record));
    if (error) {
      throw new Error(`Supabase createCommitment failed: ${error.message}`);
    }
    return record;
  }

  const db = await readLocalDb();
  db.commitments.unshift(record);
  await writeLocalDb(db);
  return record;
}

export async function updateCommitmentById(
  id: string,
  patch: Partial<
    Pick<
      CommitmentRecord,
      | "commitment"
      | "owner"
      | "expectedDeadline"
      | "expectedDeadlineRaw"
      | "status"
      | "relatedTaskId"
    >
  >
): Promise<CommitmentRecord | null> {
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("commitments")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Supabase fetch commitment failed: ${error.message}`);
    if (!data) return null;

    const current = mapSupabaseCommitmentRow(data as Record<string, unknown>);
    const updated: CommitmentRecord = {
      ...current,
      ...patch,
      updatedAt: nowIso,
      completedAt:
        patch.status === "completed"
          ? current.completedAt ?? nowIso
          : patch.status
            ? null
            : current.completedAt,
    };

    const { error: updateErr } = await supabase
      .from("commitments")
      .update(mapCommitmentToSupabaseRow(updated))
      .eq("id", id);
    if (updateErr) {
      throw new Error(`Supabase updateCommitment failed: ${updateErr.message}`);
    }
    return updated;
  }

  const db = await readLocalDb();
  const idx = db.commitments.findIndex((c) => c.id === id);
  if (idx === -1) return null;

  const current = db.commitments[idx];
  const updated: CommitmentRecord = {
    ...current,
    ...patch,
    updatedAt: nowIso,
    completedAt:
      patch.status === "completed"
        ? current.completedAt ?? nowIso
        : patch.status
          ? null
          : current.completedAt,
  };
  db.commitments[idx] = updated;
  await writeLocalDb(db);
  return updated;
}

export async function deleteCommitmentById(id: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("commitments").delete().eq("id", id);
    if (error) {
      throw new Error(`Supabase deleteCommitment failed: ${error.message}`);
    }
    return true;
  }

  const db = await readLocalDb();
  const before = db.commitments.length;
  db.commitments = db.commitments.filter((c) => c.id !== id);
  if (db.commitments.length === before) return false;
  await writeLocalDb(db);
  return true;
}

// ---------------------------------------------------------------------------
// Task History & Sync History
// ---------------------------------------------------------------------------

export async function listTaskHistory(taskId?: string): Promise<TaskHistoryEvent[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    let query = supabase
      .from("task_history")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (taskId) query = query.eq("task_id", taskId);
    const { data, error } = await query;
    if (error) throw new Error(`Supabase listTaskHistory failed: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      taskId: String(row.task_id),
      eventType: row.event_type as TaskHistoryEvent["eventType"],
      fromScheduledDate: row.from_scheduled_date
        ? String(row.from_scheduled_date)
        : null,
      toScheduledDate: row.to_scheduled_date ? String(row.to_scheduled_date) : null,
      details: String(row.details ?? ""),
      createdAt: String(row.created_at),
    }));
  }

  const db = await readLocalDb();
  const events = taskId
    ? db.taskHistory.filter((e) => e.taskId === taskId)
    : db.taskHistory;
  return events.slice(0, 200);
}

export async function listSyncHistory(limit = 25): Promise<SyncHistoryRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("sync_history")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Supabase listSyncHistory failed: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      provider: row.provider as SyncHistoryRecord["provider"],
      status: row.status as SyncHistoryRecord["status"],
      startedAt: String(row.started_at),
      completedAt: String(row.completed_at),
      meetingsChecked: Number(row.meetings_checked ?? 0),
      meetingsProcessed: Number(row.meetings_processed ?? 0),
      meetingsPendingTranscript: Number(row.meetings_pending_transcript ?? 0),
      meetingsSkippedDuplicate: Number(row.meetings_skipped_duplicate ?? 0),
      tasksCreated: Number(row.tasks_created ?? 0),
      commitmentsCreated: Number(row.commitments_created ?? 0),
      errorMessage: row.error_message ? String(row.error_message) : null,
    }));
  }

  const db = await readLocalDb();
  return db.syncHistory.slice(0, limit);
}

export async function recordSyncHistory(
  entry: Omit<SyncHistoryRecord, "id">
): Promise<SyncHistoryRecord> {
  const record: SyncHistoryRecord = {
    ...entry,
    id: crypto.randomUUID(),
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase
      .from("sync_history")
      .insert({
        id: record.id,
        provider: record.provider,
        status: record.status,
        started_at: record.startedAt,
        completed_at: record.completedAt,
        meetings_checked: record.meetingsChecked,
        meetings_processed: record.meetingsProcessed,
        meetings_pending_transcript: record.meetingsPendingTranscript,
        meetings_skipped_duplicate: record.meetingsSkippedDuplicate,
        tasks_created: record.tasksCreated,
        commitments_created: record.commitmentsCreated,
        error_message: record.errorMessage,
      })
      .then(() => {}, () => {});
    return record;
  }

  const db = await readLocalDb();
  db.syncHistory.unshift(record);
  db.syncHistory = db.syncHistory.slice(0, 50);
  await writeLocalDb(db);
  return record;
}

// ---------------------------------------------------------------------------
// User Settings
// ---------------------------------------------------------------------------

export async function getUserSettings(): Promise<UserSettings> {
  const defaults = createDefaultSettings();
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("user_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    if (error || !data) return defaults;
    return {
      userIdentity: String(data.user_identity ?? defaults.userIdentity),
      timezone: String(data.timezone ?? defaults.timezone),
      dailyRolloverTime: String(data.daily_rollover_time ?? defaults.dailyRolloverTime),
      autoRolloverEnabled: Boolean(
        data.auto_rollover_enabled ?? defaults.autoRolloverEnabled
      ),
      syncEnabled: Boolean(data.sync_enabled ?? defaults.syncEnabled),
      syncIntervalMinutes: Number(
        data.sync_interval_minutes ?? defaults.syncIntervalMinutes
      ),
      primaryModel: String(data.primary_model ?? defaults.primaryModel),
      fallbackModel: String(data.fallback_model ?? defaults.fallbackModel),
      theme:
        data.theme === "light" || data.theme === "dark"
          ? data.theme
          : defaults.theme,
      accentColor:
        data.accent_color === "violet" ||
        data.accent_color === "indigo" ||
        data.accent_color === "cyan" ||
        data.accent_color === "emerald"
          ? data.accent_color
          : defaults.accentColor,
      arenaMode:
        data.arena_mode === "champions_arena" ||
        data.arena_mode === "tribal_chief" ||
        data.arena_mode === "the_chase" ||
        data.arena_mode === "captains_room"
          ? data.arena_mode
          : defaults.arenaMode,
      aiPersonality:
        data.ai_personality === "tribal_chief" ||
        data.ai_personality === "the_chase" ||
        data.ai_personality === "the_captain" ||
        data.ai_personality === "the_manager"
          ? data.ai_personality
          : defaults.aiPersonality,
      legendsCorner:
        data.legends_corner === "tribal_chief" ||
        data.legends_corner === "chase_master" ||
        data.legends_corner === "captain" ||
        data.legends_corner === "all_three"
          ? data.legends_corner
          : defaults.legendsCorner,
      dailyEntranceEnabled:
        typeof data.daily_entrance_enabled === "boolean"
          ? data.daily_entrance_enabled
          : defaults.dailyEntranceEnabled,
      gamificationEnabled:
        typeof data.gamification_enabled === "boolean"
          ? data.gamification_enabled
          : defaults.gamificationEnabled,
      notifications: {
        ...defaults.notifications,
        ...((data.notifications as Partial<UserSettings["notifications"]>) ?? {}),
      },
      updatedAt: String(data.updated_at ?? defaults.updatedAt),
    };
  }

  const db = await readLocalDb();
  return {
    ...defaults,
    ...db.userSettings,
    arenaMode: db.userSettings.arenaMode ?? defaults.arenaMode,
    aiPersonality: db.userSettings.aiPersonality ?? defaults.aiPersonality,
    legendsCorner: db.userSettings.legendsCorner ?? defaults.legendsCorner,
    dailyEntranceEnabled:
      typeof db.userSettings.dailyEntranceEnabled === "boolean"
        ? db.userSettings.dailyEntranceEnabled
        : defaults.dailyEntranceEnabled,
  };
}

export async function updateUserSettings(
  patch: Partial<Omit<UserSettings, "notifications" | "updatedAt">> & {
    notifications?: Partial<UserSettings["notifications"]>;
  }
): Promise<UserSettings> {
  const current = await getUserSettings();
  const updated: UserSettings = {
    ...current,
    ...patch,
    notifications: {
      ...current.notifications,
      ...(patch.notifications ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const basePayload = {
      id: "default",
      user_identity: updated.userIdentity,
      timezone: updated.timezone,
      daily_rollover_time: updated.dailyRolloverTime,
      auto_rollover_enabled: updated.autoRolloverEnabled,
      sync_enabled: updated.syncEnabled,
      sync_interval_minutes: updated.syncIntervalMinutes,
      primary_model: updated.primaryModel,
      fallback_model: updated.fallbackModel,
      notifications: updated.notifications,
      updated_at: updated.updatedAt,
    };
    const legendsPayload = {
      ...basePayload,
      theme: updated.theme ?? "dark",
      accent_color: updated.accentColor ?? "violet",
      arena_mode: updated.arenaMode ?? "champions_arena",
      ai_personality: updated.aiPersonality ?? "the_manager",
      legends_corner: updated.legendsCorner ?? "all_three",
      daily_entrance_enabled: updated.dailyEntranceEnabled ?? true,
      gamification_enabled: updated.gamificationEnabled ?? true,
    };
    const arenaPayload = {
      ...basePayload,
      theme: updated.theme ?? "dark",
      accent_color: updated.accentColor ?? "violet",
      arena_mode: updated.arenaMode ?? "champions_arena",
      ai_personality: updated.aiPersonality ?? "the_manager",
      gamification_enabled: updated.gamificationEnabled ?? true,
    };
    const extendedPayload = {
      ...basePayload,
      theme: updated.theme ?? "dark",
      accent_color: updated.accentColor ?? "violet",
      gamification_enabled: updated.gamificationEnabled ?? true,
    };
    const { error } = await supabase
      .from("user_settings")
      .upsert(legendsPayload);
    if (error) {
      // Fallback if migration 005, 004, or 002 has not been applied yet
      const { error: arenaErr } = await supabase
        .from("user_settings")
        .upsert(arenaPayload);
      if (arenaErr) {
        const { error: extErr } = await supabase
          .from("user_settings")
          .upsert(extendedPayload);
        if (extErr) {
          const { error: fallbackErr } = await supabase
            .from("user_settings")
            .upsert(basePayload);
          if (fallbackErr) {
            throw new Error(
              `Supabase updateUserSettings failed: ${fallbackErr.message}`
            );
          }
        }
      }
    }
    return updated;
  }

  const db = await readLocalDb();
  db.userSettings = updated;
  await writeLocalDb(db);
  return updated;
}

// ---------------------------------------------------------------------------
// Wispr Flow OAuth Token & PKCE State Storage (Server-Side Only)
// ---------------------------------------------------------------------------

export async function getWisprTokens(): Promise<WisprStoredTokens | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("oauth_connections")
      .select("tokens_encrypted")
      .eq("provider", "wispr_flow")
      .maybeSingle();
    if (error || !data) return null;
    return data.tokens_encrypted as WisprStoredTokens;
  }

  const db = await readLocalDb();
  return db.wisprTokens ?? null;
}

export async function saveWisprTokens(tokens: WisprStoredTokens): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("oauth_connections").upsert({
      provider: "wispr_flow",
      tokens_encrypted: tokens,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(`Supabase saveWisprTokens failed: ${error.message}`);
    return;
  }

  const db = await readLocalDb();
  db.wisprTokens = tokens;
  await writeLocalDb(db);
}

export async function clearWisprTokens(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.from("oauth_connections").delete().eq("provider", "wispr_flow");
    return;
  }

  const db = await readLocalDb();
  db.wisprTokens = null;
  await writeLocalDb(db);
}

export async function saveWisprPendingState(
  pending: WisprOAuthPendingState
): Promise<void> {
  const db = await readLocalDb();
  const cutoff = Date.now() - 15 * 60 * 1000;
  db.wisprPendingStates = [
    ...db.wisprPendingStates.filter((s) => Date.parse(s.createdAt) > cutoff),
    pending,
  ];
  await writeLocalDb(db);
}

export async function consumeWisprPendingState(
  state: string
): Promise<WisprOAuthPendingState | null> {
  const db = await readLocalDb();
  const found = db.wisprPendingStates.find((s) => s.state === state) ?? null;
  db.wisprPendingStates = db.wisprPendingStates.filter((s) => s.state !== state);
  await writeLocalDb(db);
  return found;
}


// ---------------------------------------------------------------------------
// MeetFlow Arcade — Server-Authoritative Rolling-Window Sessions & High Scores
// ---------------------------------------------------------------------------

let arcadeMutationQueue: Promise<unknown> = Promise.resolve();

function withArcadeLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = arcadeMutationQueue.then(fn, fn);
  arcadeMutationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function mapSupabaseArcadeSessionRow(
  row: Record<string, unknown>
): ArcadeSessionRecord {
  return {
    id: String(row.id),
    gameId: row.game_id as ArcadeGameId,
    tabId: String(row.tab_id),
    startedAt: String(row.started_at),
    lastHeartbeatAt: String(row.last_heartbeat_at),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    endReason: (row.end_reason as ArcadeSessionEndReason | null) ?? null,
  };
}

async function fetchRecentArcadeSessions(
  nowMs: number
): Promise<{ sessions: ArcadeSessionRecord[]; usingSupabase: boolean }> {
  const cutoffIso = new Date(nowMs - ARCADE_WINDOW_MS - 60_000).toISOString();
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("arcade_sessions")
      .select("*")
      .or(`ended_at.is.null,ended_at.gte.${cutoffIso}`)
      .order("started_at", { ascending: true });
    if (!error && data) {
      return {
        sessions: data.map((r) =>
          mapSupabaseArcadeSessionRow(r as Record<string, unknown>)
        ),
        usingSupabase: true,
      };
    }
  }

  const db = await readLocalDb();
  const relevant = db.arcadeSessions.filter(
    (s) => s.endedAt === null || s.endedAt >= cutoffIso
  );
  return { sessions: relevant, usingSupabase: false };
}

async function persistArcadeSessions(
  sessions: ArcadeSessionRecord[],
  usingSupabase: boolean,
  changedIds: Set<string>,
  nowMs: number
): Promise<void> {
  const supabase = getSupabaseClient();
  if (usingSupabase && supabase) {
    for (const s of sessions) {
      if (!changedIds.has(s.id)) continue;
      await supabase.from("arcade_sessions").upsert({
        id: s.id,
        game_id: s.gameId,
        tab_id: s.tabId,
        started_at: s.startedAt,
        last_heartbeat_at: s.lastHeartbeatAt,
        ended_at: s.endedAt,
        end_reason: s.endReason,
      });
    }
    return;
  }

  const cutoffIso = new Date(nowMs - ARCADE_WINDOW_MS * 2).toISOString();
  const db = await readLocalDb();
  const byId = new Map(db.arcadeSessions.map((s) => [s.id, s]));
  for (const s of sessions) {
    byId.set(s.id, s);
  }
  db.arcadeSessions = Array.from(byId.values()).filter(
    (s) => s.endedAt === null || s.endedAt >= cutoffIso
  );
  await writeLocalDb(db);
}

export async function listArcadeScores(): Promise<ArcadeScoreRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.from("arcade_scores").select("*");
    if (!error && data) {
      return data.map((row) => ({
        gameId: row.game_id as ArcadeGameId,
        bestScore: Number(row.best_score ?? 0),
        stats: (row.stats as Record<string, number>) ?? {},
        updatedAt: String(row.updated_at),
      }));
    }
  }

  const db = await readLocalDb();
  return db.arcadeScores;
}

export async function saveArcadeScore(params: {
  gameId: ArcadeGameId;
  score?: number;
  lowerIsBetter?: boolean;
  statsDelta?: Record<string, number>;
}): Promise<ArcadeScoreRecord[]> {
  return withArcadeLock(async () => {
    const nowIso = new Date().toISOString();
    const existing = await listArcadeScores();
    const current = existing.find((s) => s.gameId === params.gameId);

    let bestScore = current?.bestScore ?? 0;
    if (typeof params.score === "number" && params.score > 0) {
      if (params.lowerIsBetter) {
        bestScore =
          bestScore === 0 ? params.score : Math.min(bestScore, params.score);
      } else {
        bestScore = Math.max(bestScore, params.score);
      }
    }

    const nextStats: Record<string, number> = { ...(current?.stats ?? {}) };
    if (params.statsDelta) {
      for (const [k, delta] of Object.entries(params.statsDelta)) {
        nextStats[k] = (nextStats[k] ?? 0) + delta;
      }
    }

    const updatedRecord: ArcadeScoreRecord = {
      gameId: params.gameId,
      bestScore,
      stats: nextStats,
      updatedAt: nowIso,
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      const { error } = await supabase.from("arcade_scores").upsert({
        game_id: updatedRecord.gameId,
        best_score: updatedRecord.bestScore,
        stats: updatedRecord.stats,
        updated_at: updatedRecord.updatedAt,
      });
      if (!error) {
        return listArcadeScores();
      }
    }

    const db = await readLocalDb();
    const idx = db.arcadeScores.findIndex((s) => s.gameId === params.gameId);
    if (idx === -1) {
      db.arcadeScores.push(updatedRecord);
    } else {
      db.arcadeScores[idx] = updatedRecord;
    }
    await writeLocalDb(db);
    return db.arcadeScores;
  });
}

export async function getArcadeStatus(nowMs: number = Date.now()): Promise<{
  allowance: ArcadeAllowanceStatus;
  scores: ArcadeScoreRecord[];
}> {
  return withArcadeLock(async () => {
    const { sessions: rawSessions, usingSupabase } =
      await fetchRecentArcadeSessions(nowMs);
    const { sessions, closedStaleIds } = resolveStaleSessions(
      rawSessions,
      nowMs
    );

    const changedIds = new Set<string>(closedStaleIds);
    let allowance = computeArcadeAllowance(sessions, nowMs);

    // If an active session just exhausted the allowance, auto-end it at server time
    if (allowance.isExhausted && allowance.activeSession) {
      const activeId = allowance.activeSession.id;
      const nowIso = new Date(nowMs).toISOString();
      const updated = sessions.map((s) =>
        s.id === activeId
          ? {
              ...s,
              lastHeartbeatAt: nowIso,
              endedAt: nowIso,
              endReason: "limit_reached" as const,
            }
          : s
      );
      changedIds.add(activeId);
      await persistArcadeSessions(updated, usingSupabase, changedIds, nowMs);
      allowance = computeArcadeAllowance(updated, nowMs);
    } else if (changedIds.size > 0) {
      await persistArcadeSessions(sessions, usingSupabase, changedIds, nowMs);
    }

    const scores = await listArcadeScores();
    return { allowance, scores };
  });
}

export async function mutateArcadeSession(params: {
  action: "start" | "heartbeat" | "pause" | "end";
  gameId: ArcadeGameId;
  tabId: string;
  sessionId?: string | null;
  nowMs?: number;
}): Promise<{
  allowance: ArcadeAllowanceStatus;
  session: ArcadeSessionRecord | null;
  shouldPause: boolean;
  reason?: string;
}> {
  return withArcadeLock(async () => {
    const nowMs = params.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { sessions: rawSessions, usingSupabase } =
      await fetchRecentArcadeSessions(nowMs);
    const { sessions: cleaned, closedStaleIds } = resolveStaleSessions(
      rawSessions,
      nowMs
    );
    const changedIds = new Set<string>(closedStaleIds);
    let working = [...cleaned];

    if (params.action === "start") {
      // Close any other active session (including from another tab) so tabs NEVER double-charge
      working = working.map((s) => {
        if (s.endedAt !== null) return s;
        // Reuse existing active session if same tab & same game
        if (s.tabId === params.tabId && s.gameId === params.gameId) {
          return s;
        }
        changedIds.add(s.id);
        return {
          ...s,
          lastHeartbeatAt: nowIso,
          endedAt: nowIso,
          endReason: "replaced_by_tab" as const,
        };
      });

      const currentAllowance = computeArcadeAllowance(working, nowMs);
      if (currentAllowance.isExhausted) {
        // Ensure no session remains open
        working = working.map((s) => {
          if (s.endedAt !== null) return s;
          changedIds.add(s.id);
          return {
            ...s,
            lastHeartbeatAt: nowIso,
            endedAt: nowIso,
            endReason: "limit_reached" as const,
          };
        });
        if (changedIds.size > 0) {
          await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
        }
        return {
          allowance: computeArcadeAllowance(working, nowMs),
          session: null,
          shouldPause: true,
          reason: "limit_reached",
        };
      }

      // Check if same tab/game already has an active session
      const existingSame = working.find(
        (s) =>
          s.endedAt === null &&
          s.tabId === params.tabId &&
          s.gameId === params.gameId
      );
      if (existingSame) {
        existingSame.lastHeartbeatAt = nowIso;
        changedIds.add(existingSame.id);
        await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
        return {
          allowance: computeArcadeAllowance(working, nowMs),
          session: existingSame,
          shouldPause: false,
        };
      }

      const created: ArcadeSessionRecord = {
        id: crypto.randomUUID(),
        gameId: params.gameId,
        tabId: params.tabId,
        startedAt: nowIso,
        lastHeartbeatAt: nowIso,
        endedAt: null,
        endReason: null,
      };
      working.push(created);
      changedIds.add(created.id);
      await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
      return {
        allowance: computeArcadeAllowance(working, nowMs),
        session: created,
        shouldPause: false,
      };
    }

    if (params.action === "heartbeat") {
      const target = working.find(
        (s) =>
          s.endedAt === null &&
          (params.sessionId ? s.id === params.sessionId : s.tabId === params.tabId)
      );

      if (!target) {
        if (changedIds.size > 0) {
          await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
        }
        return {
          allowance: computeArcadeAllowance(working, nowMs),
          session: null,
          shouldPause: true,
          reason: "session_not_active",
        };
      }

      target.lastHeartbeatAt = nowIso;
      changedIds.add(target.id);

      const allowance = computeArcadeAllowance(working, nowMs);
      if (allowance.isExhausted) {
        target.endedAt = nowIso;
        target.endReason = "limit_reached";
        await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
        return {
          allowance: computeArcadeAllowance(working, nowMs),
          session: target,
          shouldPause: true,
          reason: "limit_reached",
        };
      }

      await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
      return {
        allowance,
        session: target,
        shouldPause: false,
      };
    }

    // pause or end
    const endReason: ArcadeSessionEndReason =
      params.action === "pause" ? "paused" : "closed";
    let closedSession: ArcadeSessionRecord | null = null;

    working = working.map((s) => {
      if (s.endedAt !== null) return s;
      const matches = params.sessionId
        ? s.id === params.sessionId
        : s.tabId === params.tabId;
      if (!matches) return s;
      changedIds.add(s.id);
      closedSession = {
        ...s,
        lastHeartbeatAt: nowIso,
        endedAt: nowIso,
        endReason,
      };
      return closedSession;
    });

    if (changedIds.size > 0) {
      await persistArcadeSessions(working, usingSupabase, changedIds, nowMs);
    }

    return {
      allowance: computeArcadeAllowance(working, nowMs),
      session: closedSession,
      shouldPause: false,
    };
  });
}


// ---------------------------------------------------------------------------
// MeetFlow AI Companion — Shared Conversation Memory (Web + Desktop)
// ---------------------------------------------------------------------------

export async function listAssistantMessages(
  limit = 40
): Promise<AssistantMessageRecord[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("assistant_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (!error && data) {
      return data
        .map((row) => ({
          id: String(row.id),
          role: row.role as "user" | "assistant",
          content: String(row.content),
          spokenText: row.spoken_text ? String(row.spoken_text) : undefined,
          source: (row.source as "web" | "desktop") ?? "web",
          mode: (row.mode as "text" | "voice") ?? "text",
          toolsUsed: Array.isArray(row.tools_used)
            ? (row.tools_used as string[])
            : [],
          pendingAction:
            (row.pending_action as AssistantMessageRecord["pendingAction"]) ??
            null,
          actionStatus:
            (row.action_status as AssistantMessageRecord["actionStatus"]) ??
            null,
          createdAt: String(row.created_at),
        }))
        .reverse();
    }
  }

  const db = await readLocalDb();
  return db.assistantMessages.slice(-limit);
}

export async function appendAssistantMessage(
  input: Omit<AssistantMessageRecord, "id" | "createdAt">
): Promise<AssistantMessageRecord> {
  const record: AssistantMessageRecord = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("assistant_messages").insert({
      id: record.id,
      role: record.role,
      content: record.content,
      spoken_text: record.spokenText ?? null,
      source: record.source,
      mode: record.mode,
      tools_used: record.toolsUsed ?? [],
      pending_action: record.pendingAction ?? null,
      action_status: record.actionStatus ?? null,
      created_at: record.createdAt,
    });
    if (!error) return record;
  }

  const db = await readLocalDb();
  db.assistantMessages.push(record);
  db.assistantMessages = db.assistantMessages.slice(-100);
  await writeLocalDb(db);
  return record;
}

export async function findPendingActionMessage(
  actionId: string
): Promise<AssistantMessageRecord | null> {
  const messages = await listAssistantMessages(50);
  return (
    messages.find(
      (m) =>
        m.pendingAction?.actionId === actionId &&
        m.actionStatus === "pending"
    ) ?? null
  );
}

export async function updateAssistantMessageActionStatus(
  messageId: string,
  actionStatus: "confirmed" | "denied"
): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("assistant_messages")
      .update({ action_status: actionStatus })
      .eq("id", messageId);
    if (!error) return;
  }

  const db = await readLocalDb();
  const idx = db.assistantMessages.findIndex((m) => m.id === messageId);
  if (idx !== -1) {
    db.assistantMessages[idx] = {
      ...db.assistantMessages[idx],
      actionStatus,
    };
    await writeLocalDb(db);
  }
}

export async function clearAssistantMessages(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("assistant_messages")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (!error) return;
  }

  const db = await readLocalDb();
  db.assistantMessages = [];
  await writeLocalDb(db);
}
