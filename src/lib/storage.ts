import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  MeetingRecord,
  RolloverEvent,
  TaskRecord,
} from "@/types/meetflow";
import { computeTaskFingerprint, findDuplicateTask } from "@/lib/dedup";
import { applyDailyRollover, getTodayDateString } from "@/lib/rollover";
import { createInitialSeedData } from "@/lib/sample-data";

interface LocalDatabase {
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "meetflow-db.json");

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
  };
}

async function readLocalDb(): Promise<LocalDatabase> {
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw) as LocalDatabase;
    return {
      meetings: Array.isArray(parsed.meetings) ? parsed.meetings : [],
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks.map(normalizeStoredTask)
        : [],
    };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const seed = createInitialSeedData();
      await writeLocalDb(seed);
      return seed;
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

// Supabase row mappers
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
    createdAt: String(row.created_at),
  };
}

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
  status: TaskRecord["status"];
  confirmed: boolean;
  allowDuplicate?: boolean;
}

export async function saveMeetingWithTasks(params: {
  meeting: Omit<MeetingRecord, "id" | "createdAt">;
  tasks: Omit<CreateTaskInput, "sourceMeetingId">[];
}): Promise<{
  meeting: MeetingRecord;
  createdTasks: TaskRecord[];
  skippedDuplicates: Array<{ title: string; existingTaskTitle: string; reason: string }>;
}> {
  const nowIso = new Date().toISOString();
  const today = getTodayDateString();
  const meetingId = crypto.randomUUID();

  const newMeeting: MeetingRecord = {
    ...params.meeting,
    id: meetingId,
    createdAt: nowIso,
  };

  const existingTasks = await listTasks();
  const workingSet = [...existingTasks];
  const createdTasks: TaskRecord[] = [];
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

    const newTask: TaskRecord = {
      id: crypto.randomUUID(),
      title: input.title,
      description: input.description,
      assignedPerson: input.assignedPerson,
      assignmentType:
        input.assignmentType ??
        (input.assignedPerson ? "explicit" : "unassigned"),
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
      created_at: newMeeting.createdAt,
    });
    if (meetingErr) {
      throw new Error(`Supabase insert meeting failed: ${meetingErr.message}`);
    }

    if (createdTasks.length > 0) {
      const { error: taskErr } = await supabase
        .from("tasks")
        .insert(createdTasks.map(mapTaskToSupabaseRow));
      if (taskErr) {
        throw new Error(`Supabase insert tasks failed: ${taskErr.message}`);
      }
    }
  } else {
    const db = await readLocalDb();
    db.meetings.unshift(newMeeting);
    db.tasks.unshift(...createdTasks);
    await writeLocalDb(db);
  }

  return { meeting: newMeeting, createdTasks, skippedDuplicates };
}

export async function createSingleTask(
  input: CreateTaskInput
): Promise<{ task?: TaskRecord; duplicate?: { existingTaskTitle: string; reason: string } }> {
  const existingTasks = await listTasks();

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
      input.assignmentType ??
      (input.assignedPerson ? "explicit" : "unassigned"),
    involvedPeople: input.involvedPeople ?? [],
    category: input.category,
    assignmentConfidence: input.assignmentConfidence,
    priority: input.priority,
    explicitDeadline: input.explicitDeadline,
    explicitDeadlineRaw: input.explicitDeadlineRaw,
    scheduledDate: input.scheduledDate || getTodayDateString(),
    sourceMeetingId: input.sourceMeetingId,
    sourceMeeting: input.sourceMeeting,
    supportingContext: input.supportingContext,
    status: input.status,
    carryForwardCount: 0,
    rolloverHistory: [],
    confirmed: input.confirmed,
    fingerprint: computeTaskFingerprint(input.title, input.assignedPerson),
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: input.status === "completed" ? nowIso : null,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("tasks")
      .insert(mapTaskToSupabaseRow(newTask));
    if (error) throw new Error(`Supabase createTask failed: ${error.message}`);
  } else {
    const db = await readLocalDb();
    db.tasks.unshift(newTask);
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
      | "status"
      | "confirmed"
    >
  >
): Promise<TaskRecord | null> {
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data: existingRow, error: fetchErr } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (fetchErr) throw new Error(`Supabase fetch task failed: ${fetchErr.message}`);
    if (!existingRow) return null;

    const current = mapSupabaseTaskRow(existingRow as Record<string, unknown>);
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

    const { error: updateErr } = await supabase
      .from("tasks")
      .update(mapTaskToSupabaseRow(updated))
      .eq("id", id);
    if (updateErr) throw new Error(`Supabase updateTask failed: ${updateErr.message}`);
    return updated;
  }

  const db = await readLocalDb();
  const index = db.tasks.findIndex((t) => t.id === id);
  if (index === -1) return null;

  const current = db.tasks[index];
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

  db.tasks[index] = updated;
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
  targetDate: string = getTodayDateString()
): Promise<{
  rolledCount: number;
  rolledTaskIds: string[];
  targetDate: string;
  tasks: TaskRecord[];
}> {
  const tasks = await listTasks();
  const result = applyDailyRollover(tasks, targetDate);

  if (result.rolledTaskIds.length > 0) {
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
    } else {
      const db = await readLocalDb();
      db.tasks = result.updatedTasks;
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
