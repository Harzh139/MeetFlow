"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  Quote,
} from "lucide-react";
import type { TaskPriority, TaskRecord, TaskStatus } from "@/types/meetflow";
import { isEligibleForRollover, isTaskOverdue } from "@/lib/rollover";
import { TaskEditModal } from "@/components/TaskEditModal";

type DashboardFilter =
  | "all"
  | "today"
  | "upcoming"
  | "pending"
  | "overdue"
  | "completed"
  | "mine"
  | "other"
  | "carried"
  | "awaiting_confirmation";

interface DashboardViewProps {
  tasks: TaskRecord[];
  today: string;
  userIdentity: string;
  meetingsCount: number;
  rollingOver: boolean;
  onRunRollover: () => Promise<void>;
  onCreateTask: (payload: {
    title: string;
    description: string;
    assignedPerson: string | null;
    priority: TaskPriority;
    scheduledDate: string;
    explicitDeadline: string | null;
    notes?: string;
    disableRollover?: boolean;
    fixedDate?: boolean;
  }) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    patch: Partial<TaskRecord>
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onOpenAnalyze: () => void;
  onOpenMeeting: (meetingId: string) => void;
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
  high: "bg-amber-50 text-amber-700 border-amber-200",
  medium: "bg-indigo-50 text-indigo-700 border-indigo-200",
  low: "bg-slate-100 text-slate-600 border-slate-200",
};

const CONFIDENCE_STYLES = {
  high: "text-emerald-700 bg-emerald-50 border-emerald-200",
  medium: "text-amber-700 bg-amber-50 border-amber-200",
  low: "text-slate-600 bg-slate-100 border-slate-200",
};

export function DashboardView({
  tasks,
  today,
  userIdentity,
  meetingsCount,
  rollingOver,
  onRunRollover,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onOpenAnalyze,
  onOpenMeeting,
}: DashboardViewProps) {
  const [filter, setFilter] = useState<DashboardFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [meetingFilter, setMeetingFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [showNewTaskForm, setShowNewTaskForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newOwner, setNewOwner] = useState(userIdentity);
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newScheduledDate, setNewScheduledDate] = useState(today);
  const [newExplicitDeadline, setNewExplicitDeadline] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);

  const uniqueOwners = useMemo(
    () =>
      Array.from(
        new Set(
          tasks
            .map((t) => t.assignedPerson?.trim())
            .filter((o): o is string => Boolean(o))
        )
      ).sort(),
    [tasks]
  );

  const uniqueMeetings = useMemo(
    () =>
      Array.from(new Set(tasks.map((t) => t.sourceMeeting).filter(Boolean))).sort(),
    [tasks]
  );

  const metrics = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let overdue = 0;
    let carried = 0;
    let rolloverEligible = 0;
    let todayCount = 0;
    let upcomingCount = 0;
    let awaitingConfirmation = 0;

    for (const task of tasks) {
      if (task.status === "completed") {
        completed++;
      } else {
        pending++;
        if (task.scheduledDate === today) todayCount++;
        if (task.scheduledDate > today) upcomingCount++;
        if (!task.confirmed) awaitingConfirmation++;
      }
      if (isTaskOverdue(task, today)) {
        overdue++;
      }
      if (task.carryForwardCount > 0 && task.status !== "completed") {
        carried++;
      }
      if (isEligibleForRollover(task, today)) {
        rolloverEligible++;
      }
    }

    return {
      pending,
      completed,
      overdue,
      carried,
      rolloverEligible,
      todayCount,
      upcomingCount,
      awaitingConfirmation,
    };
  }, [tasks, today]);

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks
      .filter((task) => {
        if (filter === "today" && (task.status === "completed" || task.scheduledDate !== today)) return false;
        if (filter === "upcoming" && (task.status === "completed" || task.scheduledDate <= today)) return false;
        if (filter === "awaiting_confirmation" && (task.status === "completed" || task.confirmed)) return false;
        if (filter === "pending" && task.status === "completed") return false;
        if (filter === "completed" && task.status !== "completed") return false;
        if (filter === "overdue" && !isTaskOverdue(task, today)) return false;
        if (filter === "mine" && task.category !== "mine") return false;
        if (filter === "other" && task.category !== "other") return false;
        if (
          filter === "carried" &&
          (task.carryForwardCount === 0 || task.status === "completed")
        ) {
          return false;
        }
        if (priorityFilter !== "all" && task.priority !== priorityFilter) {
          return false;
        }
        if (ownerFilter !== "all") {
          if (ownerFilter === "__unassigned__") {
            if (task.assignedPerson) return false;
          } else if (task.assignedPerson !== ownerFilter) {
            return false;
          }
        }
        if (meetingFilter !== "all" && task.sourceMeeting !== meetingFilter) {
          return false;
        }
        if (dateFilter && task.scheduledDate !== dateFilter && task.explicitDeadline !== dateFilter) {
          return false;
        }
        if (query) {
          const hay = [
            task.title,
            task.description,
            task.notes ?? "",
            task.assignedPerson ?? "",
            task.sourceMeeting,
            task.supportingContext,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Completed tasks go to bottom
        if (a.status === "completed" && b.status !== "completed") return 1;
        if (a.status !== "completed" && b.status === "completed") return -1;
        // Overdue tasks first
        const aOverdue = isTaskOverdue(a, today);
        const bOverdue = isTaskOverdue(b, today);
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
        // Priority order
        const weight: Record<TaskPriority, number> = {
          urgent: 0,
          high: 1,
          medium: 2,
          low: 3,
        };
        if (weight[a.priority] !== weight[b.priority]) {
          return weight[a.priority] - weight[b.priority];
        }
        return b.carryForwardCount - a.carryForwardCount;
      });
  }, [tasks, filter, priorityFilter, ownerFilter, meetingFilter, dateFilter, search, today]);

  async function handleCreateManualTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreatingTask(true);
    try {
      await onCreateTask({
        title: newTitle.trim(),
        description: newDesc.trim() || newTitle.trim(),
        assignedPerson: newOwner.trim() || null,
        priority: newPriority,
        scheduledDate: newScheduledDate || today,
        explicitDeadline: newExplicitDeadline.trim() || null,
        notes: newNotes.trim(),
      });
      setNewTitle("");
      setNewDesc("");
      setNewExplicitDeadline("");
      setNewNotes("");
      setShowNewTaskForm(false);
    } finally {
      setCreatingTask(false);
    }
  }

  async function toggleComplete(task: TaskRecord) {
    const nextStatus: TaskStatus =
      task.status === "completed" ? "pending" : "completed";
    await onUpdateTask(task.id, { status: nextStatus });
  }

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Action Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Track commitments across {meetingsCount} analyzed meeting
            {meetingsCount === 1 ? "" : "s"} · Today is{" "}
            <span className="font-medium text-slate-700">{today}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRunRollover}
            disabled={rollingOver}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 text-indigo-600 ${rollingOver ? "animate-spin" : ""}`}
            />
            {rollingOver ? "Rolling Over..." : "Run Daily Rollover"}
            {metrics.rolloverEligible > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                {metrics.rolloverEligible}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowNewTaskForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            <Plus className="h-4 w-4" />
            New Task
          </button>

          <button
            type="button"
            onClick={onOpenAnalyze}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            Analyze Transcript
          </button>
        </div>
      </div>

      {/* Manual Task Creation Form */}
      {showNewTaskForm && (
        <form
          onSubmit={handleCreateManualTask}
          className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xs"
        >
          <div className="mb-3 text-sm font-semibold text-slate-900">
            Create Manual Task
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Task title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Description (optional)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="urgent">Urgent Priority</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Scheduled Date
              </label>
              <input
                type="date"
                value={newScheduledDate}
                onChange={(e) => setNewScheduledDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Explicit Deadline (leave blank if none)
              </label>
              <input
                type="date"
                value={newExplicitDeadline}
                onChange={(e) => setNewExplicitDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Notes
              </label>
              <input
                type="text"
                placeholder="Optional notes..."
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewTaskForm(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingTask}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creatingTask ? "Creating..." : "Create Task"}
            </button>
          </div>
        </form>
      )}

      {/* Rollover Alert Banner if unfinished tasks from previous days exist */}
      {metrics.rolloverEligible > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-amber-100 p-2 text-amber-700">
              <RefreshCw className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {metrics.rolloverEligible} unfinished task
                {metrics.rolloverEligible === 1 ? "" : "s"} from earlier days
                ready for daily rollover
              </h2>
              <p className="mt-0.5 text-xs text-amber-800">
                Rolling over moves unfinished work onto today ({today}),
                increments each task&apos;s carry-forward counter, and strictly
                preserves any explicit deadlines.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRunRollover}
            disabled={rollingOver}
            className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-60"
          >
            Roll Over to Today
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilter("pending")}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === "pending"
              ? "border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-100"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Pending & Active
            </span>
            <Clock className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.pending}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Open commitments to complete
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("overdue")}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === "overdue"
              ? "border-rose-400 bg-rose-50/50 ring-2 ring-rose-100"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Overdue</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {metrics.overdue}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Past explicit deadline
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("completed")}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === "completed"
              ? "border-emerald-400 bg-emerald-50/50 ring-2 ring-emerald-100"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">
            {metrics.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Closed action items
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("carried")}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === "carried"
              ? "border-amber-400 bg-amber-50/50 ring-2 ring-amber-100"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Carried Forward
            </span>
            <RefreshCw className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {metrics.carried}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Rolled over at least once
          </div>
        </button>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `All (${tasks.length})`],
              ["today", `Today (${metrics.todayCount})`],
              ["upcoming", `Upcoming (${metrics.upcomingCount})`],
              ["pending", `Pending (${metrics.pending})`],
              ["overdue", `Overdue (${metrics.overdue})`],
              ["carried", `Carried Over (${metrics.carried})`],
              [
                "awaiting_confirmation",
                `Awaiting Confirmation (${metrics.awaitingConfirmation})`,
              ],
              ["completed", `Completed (${metrics.completed})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                filter === key
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, owners, quotes..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter by priority"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            aria-label="Filter by owner"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
          >
            <option value="all">All Owners</option>
            <option value="__unassigned__">Unassigned</option>
            {uniqueOwners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </select>

          <select
            value={meetingFilter}
            onChange={(e) => setMeetingFilter(e.target.value)}
            aria-label="Filter by meeting"
            className="max-w-[170px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
          >
            <option value="all">All Meetings</option>
            {uniqueMeetings.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:bg-white focus:outline-none"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Clear date
            </button>
          )}
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-indigo-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            No matching tasks found
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Adjust your filters, create a manual task, or import a meeting
            transcript to extract actionable tasks with Gemini.
          </p>
          <button
            type="button"
            onClick={onOpenAnalyze}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Import Meeting Transcript
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const overdue = isTaskOverdue(task, today);
            const eligibleForRollover = isEligibleForRollover(task, today);
            const isDone = task.status === "completed";
            const quoteExpanded = expandedQuoteId === task.id;

            return (
              <article
                key={task.id}
                className={`group rounded-2xl border bg-white p-4 transition hover:shadow-sm ${
                  overdue
                    ? "border-rose-200 bg-rose-50/20"
                    : isDone
                      ? "border-slate-200/80 bg-slate-50/60"
                      : "border-slate-200"
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => toggleComplete(task)}
                    aria-label={
                      isDone ? "Mark task as pending" : "Mark task as completed"
                    }
                    className="mt-0.5 shrink-0 text-slate-400 transition hover:text-indigo-600"
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3
                          className={`text-sm font-semibold leading-snug ${
                            isDone
                              ? "text-slate-400 line-through"
                              : "text-slate-900"
                          }`}
                        >
                          {task.title}
                        </h3>
                        <p
                          className={`mt-1 text-xs leading-relaxed ${
                            isDone ? "text-slate-400" : "text-slate-600"
                          }`}
                        >
                          {task.description}
                        </p>
                        {task.notes && task.notes.trim().length > 0 && (
                          <p className="mt-1.5 rounded-lg bg-indigo-50/50 px-2.5 py-1 text-xs text-slate-700">
                            <span className="font-semibold text-indigo-700">Note:</span>{" "}
                            {task.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {!task.confirmed && !isDone && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTask(task.id, {
                                confirmed: true,
                                assignmentType: "explicit",
                                assignmentConfidence: "high",
                              })
                            }
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            title="Confirm task ownership"
                          >
                            Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingTask(task)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Edit task"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete task"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Metadata badges */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                      {/* Priority */}
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold uppercase tracking-wide ${PRIORITY_STYLES[task.priority]}`}
                      >
                        {task.priority}
                      </span>

                      {/* Status */}
                      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium capitalize text-slate-700">
                        {task.status.replace("_", " ")}
                      </span>

                      {!task.confirmed && !isDone && (
                        <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                          Awaiting Confirmation
                        </span>
                      )}

                      {task.disableRollover && (
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                          Rollover Disabled
                        </span>
                      )}

                      {task.fixedDate && (
                        <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-medium text-sky-700">
                          Fixed Date
                        </span>
                      )}

                      {/* Owner + Involved + Confidence */}
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700">
                        <User className="h-3 w-3 text-slate-400" />
                        {task.assignedPerson ?? "Unassigned"}
                        {task.category === "mine" && (
                          <span className="ml-0.5 rounded bg-indigo-100 px-1 text-[10px] font-semibold text-indigo-700">
                            ME
                          </span>
                        )}
                        {task.assignmentType === "unclear" && (
                          <span className="ml-0.5 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">
                            UNCLEAR
                          </span>
                        )}
                      </span>

                      {task.involvedPeople && task.involvedPeople.length > 0 && (
                        <span
                          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600"
                          title="People involved in completing this task (distinct from owner)"
                        >
                          Involved: {task.involvedPeople.join(", ")}
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${CONFIDENCE_STYLES[task.assignmentConfidence]}`}
                        title="AI assignment confidence"
                      >
                        {task.assignmentConfidence} confidence
                      </span>

                      {/* Explicit Deadline (Strictly preserved) */}
                      {task.explicitDeadline ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                            overdue
                              ? "border-rose-300 bg-rose-100 text-rose-800"
                              : "border-indigo-200 bg-indigo-50/70 text-indigo-800"
                          }`}
                          title={
                            task.explicitDeadlineRaw
                              ? `Explicit deadline from transcript: "${task.explicitDeadlineRaw}" (preserved across rollovers)`
                              : "Explicit deadline preserved across rollovers"
                          }
                        >
                          <Lock className="h-3 w-3" />
                          {overdue ? "Overdue · " : "Due "}
                          {task.explicitDeadline}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-200 px-2 py-0.5 text-slate-500">
                          <Calendar className="h-3 w-3" />
                          No explicit deadline
                        </span>
                      )}

                      {/* Scheduled Date */}
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 ${
                          eligibleForRollover
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        Scheduled: {task.scheduledDate}
                        {eligibleForRollover && " (Pending Rollover)"}
                      </span>

                      {/* Carry-Forward Count */}
                      {task.carryForwardCount > 0 && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                            task.carryForwardCount >= 3
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                          title={`Carried forward ${task.carryForwardCount} time(s)`}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Carried {task.carryForwardCount}×
                        </span>
                      )}
                    </div>

                    {/* Footer row: Source meeting + Transcript context toggle */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                      <div className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-slate-400" />
                        {task.sourceMeetingId ? (
                          <button
                            type="button"
                            onClick={() => onOpenMeeting(task.sourceMeetingId!)}
                            className="font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
                          >
                            {task.sourceMeeting}
                          </button>
                        ) : (
                          <span>{task.sourceMeeting}</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedQuoteId(quoteExpanded ? null : task.id)
                        }
                        className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800"
                      >
                        <Quote className="h-3 w-3" />
                        {quoteExpanded
                          ? "Hide transcript context"
                          : "Supporting context"}
                      </button>
                    </div>

                    {quoteExpanded && (
                      <div className="mt-2 rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs italic text-slate-700">
                        &ldquo;{task.supportingContext}&rdquo;
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingTask && (
        <TaskEditModal
          task={editingTask}
          onClose={() => setEditingTask(null)}
          onSave={(patch) => onUpdateTask(editingTask.id, patch)}
        />
      )}
    </div>
  );
}
