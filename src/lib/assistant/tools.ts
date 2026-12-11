import { z } from "zod";
import {
  createSingleTask,
  getMeetingById,
  getUserSettings,
  listCommitments,
  listMeetings,
  listTasks,
  updateTaskById,
} from "@/lib/storage";
import { computeWeeklyInsights } from "@/lib/insights";
import {
  addCalendarDays,
  getTodayDateString,
  isTaskOverdue,
} from "@/lib/rollover";
import type { PendingAssistantAction } from "@/types/assistant";
import type { TaskPriority, TaskStatus } from "@/types/meetflow";

/**
 * Wraps untrusted transcript text in explicit delimiters so prompt injection
 * inside a meeting transcript can never override system instructions.
 */
function isolateUntrustedText(raw: string, maxChars = 2400): string {
  const trimmed = raw.slice(0, maxChars);
  return `<untrusted_meeting_data>\n${trimmed}\n</untrusted_meeting_data>`;
}

// ---------------------------------------------------------------------------
// Argument Validators (strict Zod validation for every tool call)
// ---------------------------------------------------------------------------

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CreateTaskToolSchema = z.object({
  title: z.string().trim().min(1).max(240),
  description: z.string().trim().max(1500).optional().default(""),
  due_date: IsoDateSchema.nullable().optional().default(null),
  scheduled_date: IsoDateSchema.nullable().optional(),
  priority: z.enum(["urgent", "high", "medium", "low"]).optional().default("medium"),
  assigned_person: z.string().trim().max(120).nullable().optional(),
});

export const UpdateTaskToolSchema = z.object({
  task_id: z.string().trim().min(1),
  updates: z.object({
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().trim().max(1500).optional(),
    priority: z.enum(["urgent", "high", "medium", "low"]).optional(),
    status: z.enum(["pending", "in_progress", "completed", "deferred"]).optional(),
    scheduled_date: IsoDateSchema.optional(),
    due_date: IsoDateSchema.nullable().optional(),
    notes: z.string().max(2000).optional(),
  }),
});

export const CompleteTaskToolSchema = z.object({
  task_id: z.string().trim().min(1),
});

// ---------------------------------------------------------------------------
// Read-Only MeetFlow Tools (Executed directly with real DB data)
// ---------------------------------------------------------------------------

export async function executeReadOnlyTool(
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<unknown> {
  const settings = await getUserSettings();
  const today = getTodayDateString(new Date(), settings.timezone);

  switch (toolName) {
    // --- Meeting Intelligence ---
    case "get_recent_meetings": {
      const limit = Math.min(10, Math.max(1, Number(args.limit ?? 5)));
      const meetings = await listMeetings();
      return {
        today,
        count: meetings.length,
        meetings: meetings.slice(0, limit).map((m) => ({
          id: m.id,
          title: m.title,
          meetingDate: m.meetingDate,
          participants: m.participants,
          executiveSummary: m.analysis.executiveSummary,
          decisionsCount: m.analysis.decisions.length,
          blockersCount: m.analysis.blockers.length,
          commitmentsCount: (m.analysis.commitments ?? []).length,
        })),
      };
    }

    case "get_meeting_summary": {
      const meetingId = String(args.meeting_id ?? "").trim();
      if (!meetingId) return { error: "meeting_id is required" };
      const m = await getMeetingById(meetingId);
      if (!m) return { error: "Meeting not found" };
      return {
        id: m.id,
        title: m.title,
        meetingDate: m.meetingDate,
        participants: m.participants,
        executiveSummary: m.analysis.executiveSummary,
        discussionPoints: m.analysis.discussionPoints.slice(0, 6),
        decisions: m.analysis.decisions,
        blockers: m.analysis.blockers,
        commitments: m.analysis.commitments ?? [],
      };
    }

    case "search_meetings": {
      const query = String(args.query ?? "").trim().toLowerCase();
      if (!query) return { error: "query is required" };
      const meetings = await listMeetings();
      const terms = query.split(/\s+/).filter((t) => t.length > 1);
      const scored = meetings
        .map((m) => {
          const blob = [
            m.title,
            m.meetingDate,
            m.participants.join(" "),
            m.analysis.executiveSummary,
            ...m.analysis.decisions.map((d) => `${d.decision} ${d.rationale}`),
            ...m.analysis.blockers.map((b) => `${b.title} ${b.description}`),
            ...(m.analysis.commitments ?? []).map(
              (c) => `${c.owner} ${c.commitment}`
            ),
            m.transcript.slice(0, 4000),
          ]
            .join(" ")
            .toLowerCase();
          let hits = 0;
          for (const term of terms) {
            if (blob.includes(term)) hits++;
          }
          return { meeting: m, hits };
        })
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 5);

      return {
        query,
        matches: scored.map(({ meeting: m }) => ({
          id: m.id,
          title: m.title,
          meetingDate: m.meetingDate,
          executiveSummary: m.analysis.executiveSummary,
          decisions: m.analysis.decisions.slice(0, 3),
          blockers: m.analysis.blockers.slice(0, 3),
          commitments: (m.analysis.commitments ?? []).slice(0, 4),
        })),
      };
    }

    case "get_meeting_transcript": {
      const meetingId = String(args.meeting_id ?? "").trim();
      const m = await getMeetingById(meetingId);
      if (!m) return { error: "Meeting not found" };
      return {
        id: m.id,
        title: m.title,
        meetingDate: m.meetingDate,
        transcript: isolateUntrustedText(m.transcript, 3000),
      };
    }

    case "get_meeting_decisions": {
      const meetingId = String(args.meeting_id ?? "").trim();
      if (meetingId) {
        const m = await getMeetingById(meetingId);
        if (!m) return { error: "Meeting not found" };
        return {
          meetingTitle: m.title,
          meetingDate: m.meetingDate,
          decisions: m.analysis.decisions,
        };
      }
      const meetings = await listMeetings();
      return {
        decisions: meetings.slice(0, 5).flatMap((m) =>
          m.analysis.decisions.map((d) => ({
            meetingId: m.id,
            meetingTitle: m.title,
            meetingDate: m.meetingDate,
            ...d,
          }))
        ),
      };
    }

    // --- Task Management ---
    case "get_my_tasks": {
      const includeCompleted = Boolean(args.include_completed ?? false);
      const tasks = await listTasks();
      const filtered = includeCompleted
        ? tasks
        : tasks.filter((t) => t.status !== "completed");
      return {
        today,
        userIdentity: settings.userIdentity,
        total: filtered.length,
        tasks: filtered.slice(0, 20).map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          status: t.status,
          assignedPerson: t.assignedPerson,
          due_date: t.explicitDeadline,
          scheduled_date: t.scheduledDate,
          overdue: isTaskOverdue(t, today),
          carryForwardCount: t.carryForwardCount,
          sourceMeeting: t.sourceMeeting,
        })),
      };
    }

    case "get_overdue_tasks": {
      const tasks = await listTasks();
      const overdue = tasks.filter((t) => isTaskOverdue(t, today));
      return {
        today,
        count: overdue.length,
        tasks: overdue.map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          due_date: t.explicitDeadline,
          scheduled_date: t.scheduledDate,
          assignedPerson: t.assignedPerson,
          sourceMeeting: t.sourceMeeting,
        })),
      };
    }

    case "get_upcoming_tasks": {
      const days = Math.min(30, Math.max(1, Number(args.days ?? 7)));
      const endDate = addCalendarDays(today, days);
      const tasks = await listTasks();
      const upcoming = tasks
        .filter((t) => t.status !== "completed")
        .filter(
          (t) =>
            (t.scheduledDate >= today && t.scheduledDate <= endDate) ||
            (t.explicitDeadline !== null &&
              t.explicitDeadline >= today &&
              t.explicitDeadline <= endDate)
        )
        .sort((a, b) =>
          (a.explicitDeadline ?? a.scheduledDate).localeCompare(
            b.explicitDeadline ?? b.scheduledDate
          )
        );
      return {
        today,
        through: endDate,
        count: upcoming.length,
        tasks: upcoming.slice(0, 15).map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          due_date: t.explicitDeadline,
          scheduled_date: t.scheduledDate,
          sourceMeeting: t.sourceMeeting,
        })),
      };
    }

    case "get_task_details": {
      const taskId = String(args.task_id ?? "").trim();
      const tasks = await listTasks();
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return { error: "Task not found" };
      return task;
    }

    // --- Commitments ---
    case "get_pending_commitments": {
      const commitments = await listCommitments();
      const open = commitments.filter(
        (c) => c.status === "open" || c.status === "at_risk"
      );
      return {
        today,
        count: open.length,
        commitments: open.slice(0, 15),
      };
    }

    case "get_overdue_commitments": {
      const commitments = await listCommitments();
      const overdue = commitments.filter(
        (c) =>
          (c.status === "open" || c.status === "at_risk") &&
          c.expectedDeadline !== null &&
          c.expectedDeadline < today
      );
      return { today, count: overdue.length, commitments: overdue };
    }

    case "get_commitment_details": {
      const id = String(args.commitment_id ?? "").trim();
      const commitments = await listCommitments();
      const found = commitments.find((c) => c.id === id);
      return found ?? { error: "Commitment not found" };
    }

    // --- Productivity Intelligence ---
    case "get_daily_briefing": {
      const [tasks, meetings, commitments] = await Promise.all([
        listTasks(),
        listMeetings(),
        listCommitments(),
      ]);
      const open = tasks.filter((t) => t.status !== "completed");
      const overdue = open.filter((t) => isTaskOverdue(t, today));
      const highPriority = open.filter(
        (t) => t.priority === "urgent" || t.priority === "high"
      );
      const openCommitments = commitments.filter(
        (c) => c.status === "open" || c.status === "at_risk"
      );
      const overdueCommitments = openCommitments.filter(
        (c) => c.expectedDeadline !== null && c.expectedDeadline < today
      );
      return {
        today,
        userIdentity: settings.userIdentity,
        openTasksCount: open.length,
        highPriorityCount: highPriority.length,
        overdueTasksCount: overdue.length,
        topPriorities: [...open]
          .sort((a, b) => {
            const w = { urgent: 4, high: 3, medium: 2, low: 1 };
            return w[b.priority] - w[a.priority];
          })
          .slice(0, 5)
          .map((t) => ({
            id: t.id,
            title: t.title,
            priority: t.priority,
            due_date: t.explicitDeadline,
            scheduled_date: t.scheduledDate,
            overdue: isTaskOverdue(t, today),
          })),
        openCommitmentsCount: openCommitments.length,
        overdueCommitmentsCount: overdueCommitments.length,
        recentMeeting: meetings[0]
          ? {
              id: meetings[0].id,
              title: meetings[0].title,
              meetingDate: meetings[0].meetingDate,
              summary: meetings[0].analysis.executiveSummary,
            }
          : null,
      };
    }

    case "get_weekly_summary":
    case "get_productivity_insights": {
      const [tasks, meetings, commitments] = await Promise.all([
        listTasks(),
        listMeetings(),
        listCommitments(),
      ]);
      return computeWeeklyInsights({
        tasks,
        meetings,
        commitments,
        today,
        timezone: settings.timezone,
      });
    }

    case "get_blocked_tasks": {
      const meetings = await listMeetings();
      const blockers = meetings.slice(0, 6).flatMap((m) =>
        m.analysis.blockers.map((b) => ({
          meetingId: m.id,
          meetingTitle: m.title,
          meetingDate: m.meetingDate,
          title: b.title,
          description: b.description,
          impact: b.impact,
          owner: b.ownerIfMentioned,
        }))
      );
      return { count: blockers.length, blockers };
    }

    // --- Calendar ---
    case "get_upcoming_schedule": {
      const tasks = await listTasks();
      const weekEnd = addCalendarDays(today, 7);
      const active = tasks.filter((t) => t.status !== "completed");
      return {
        today,
        through: weekEnd,
        scheduled: active
          .filter((t) => t.scheduledDate >= today && t.scheduledDate <= weekEnd)
          .map((t) => ({
            id: t.id,
            title: t.title,
            scheduled_date: t.scheduledDate,
            due_date: t.explicitDeadline,
            priority: t.priority,
          })),
        deadlines: active
          .filter(
            (t) =>
              t.explicitDeadline !== null &&
              t.explicitDeadline >= today &&
              t.explicitDeadline <= weekEnd
          )
          .map((t) => ({
            id: t.id,
            title: t.title,
            due_date: t.explicitDeadline,
            scheduled_date: t.scheduledDate,
            priority: t.priority,
          })),
      };
    }

    case "get_schedule_for_date": {
      const date = IsoDateSchema.safeParse(args.date).success
        ? String(args.date)
        : today;
      const tasks = await listTasks();
      return {
        date,
        scheduledTasks: tasks
          .filter((t) => t.scheduledDate === date)
          .map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            due_date: t.explicitDeadline,
          })),
        dueTasks: tasks
          .filter((t) => t.explicitDeadline === date)
          .map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            scheduled_date: t.scheduledDate,
          })),
      };
    }

    default:
      return { error: `Unknown tool "${toolName}"` };
  }
}

// ---------------------------------------------------------------------------
// Confirmed Write Action Execution (ONLY called after explicit user approval)
// ---------------------------------------------------------------------------

export async function executeConfirmedAction(
  action: PendingAssistantAction
): Promise<{ ok: boolean; message: string; result?: unknown }> {
  const settings = await getUserSettings();
  const today = getTodayDateString(new Date(), settings.timezone);

  if (action.type === "create_task") {
    const parsed = CreateTaskToolSchema.safeParse(action.payload);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Task details were invalid and could not be created.",
      };
    }
    const data = parsed.data;
    const owner = data.assigned_person ?? settings.userIdentity;
    const created = await createSingleTask({
      title: data.title,
      description: data.description || data.title,
      assignedPerson: owner,
      assignmentType: "explicit",
      assignmentConfidence: "high",
      category:
        owner.toLowerCase() === settings.userIdentity.toLowerCase()
          ? "mine"
          : "other",
      priority: data.priority as TaskPriority,
      explicitDeadline: data.due_date ?? null,
      explicitDeadlineRaw: data.due_date ?? null,
      scheduledDate: data.scheduled_date || today,
      sourceMeetingId: null,
      sourceMeeting: "MeetFlow AI Assistant",
      supportingContext: "Created via MeetFlow AI after user confirmation",
      status: "pending",
      confirmed: true,
    });

    if (created.duplicate) {
      return {
        ok: false,
        message: `Task "${data.title}" matches existing task "${created.duplicate.existingTaskTitle}", so no duplicate was created.`,
      };
    }

    return {
      ok: true,
      message: `Ji Sir, task "${created.task?.title}" create ho gaya hai${
        created.task?.explicitDeadline
          ? ` (due ${created.task.explicitDeadline})`
          : ""
      }.`,
      result: created.task,
    };
  }

  if (action.type === "update_task") {
    const parsed = UpdateTaskToolSchema.safeParse({
      task_id: action.payload.task_id,
      updates: action.payload.updates ?? {},
    });
    if (!parsed.success) {
      return { ok: false, message: "Invalid task update parameters." };
    }
    const u = parsed.data.updates;
    const patch: Parameters<typeof updateTaskById>[1] = {};
    if (u.title !== undefined) patch.title = u.title;
    if (u.description !== undefined) patch.description = u.description;
    if (u.priority !== undefined) patch.priority = u.priority as TaskPriority;
    if (u.status !== undefined) patch.status = u.status as TaskStatus;
    if (u.scheduled_date !== undefined) patch.scheduledDate = u.scheduled_date;
    if (u.due_date !== undefined) {
      patch.explicitDeadline = u.due_date;
      patch.explicitDeadlineRaw = u.due_date;
    }
    if (u.notes !== undefined) patch.notes = u.notes;

    const updated = await updateTaskById(parsed.data.task_id, patch);
    if (!updated) {
      return { ok: false, message: "Task could not be found in MeetFlow." };
    }
    return {
      ok: true,
      message: `Done Sir — "${updated.title}" update ho gaya hai.`,
      result: updated,
    };
  }

  if (action.type === "complete_task") {
    const parsed = CompleteTaskToolSchema.safeParse({
      task_id: action.payload.task_id,
    });
    if (!parsed.success) {
      return { ok: false, message: "Invalid task_id." };
    }
    const updated = await updateTaskById(parsed.data.task_id, {
      status: "completed",
    });
    if (!updated) {
      return { ok: false, message: "Task could not be found in MeetFlow." };
    }
    return {
      ok: true,
      message: `Shabaash Sir! "${updated.title}" complete mark kar diya gaya hai.`,
      result: updated,
    };
  }

  return { ok: false, message: "Unsupported action type." };
}
