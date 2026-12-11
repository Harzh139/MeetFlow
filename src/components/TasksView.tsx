"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  Video,
  X,
} from "lucide-react";
import type { TaskPriority, TaskRecord, TaskStatus } from "@/types/meetflow";
import { isEligibleForRollover, isTaskOverdue } from "@/lib/rollover";
import { TaskEditModal } from "@/components/TaskEditModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

type TaskFilter = "all" | "today" | "upcoming" | "overdue" | "completed";

interface TasksViewProps {
  tasks: TaskRecord[];
  today: string;
  userIdentity: string;
  rollingOver: boolean;
  initialOpenNewTask?: boolean;
  onConsumeInitialNewTask?: () => void;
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
  onUpdateTask: (taskId: string, patch: Partial<TaskRecord>) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onOpenMeeting: (meetingId: string) => void;
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  urgent: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
  high: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
  medium: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  low: "bg-zinc-500/15 text-zinc-300 border border-zinc-500/30",
};

const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  deferred: "Deferred",
};

export function TasksView({
  tasks,
  today,
  userIdentity,
  rollingOver,
  initialOpenNewTask,
  onConsumeInitialNewTask,
  onRunRollover,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onOpenMeeting,
}: TasksViewProps) {
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">("all");
  const [search, setSearch] = useState("");
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [deletingTask, setDeletingTask] = useState<TaskRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [showNewModal, setShowNewModal] = useState(Boolean(initialOpenNewTask));
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newOwner, setNewOwner] = useState(userIdentity);
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newScheduledDate, setNewScheduledDate] = useState(today);
  const [newDueDate, setNewDueDate] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [creating, setCreating] = useState(false);

  React.useEffect(() => {
    if (initialOpenNewTask) {
      setShowNewModal(true);
      onConsumeInitialNewTask?.();
    }
  }, [initialOpenNewTask, onConsumeInitialNewTask]);

  const counts = useMemo(() => {
    const active = tasks.filter((t) => t.status !== "completed");
    return {
      all: tasks.length,
      today: active.filter(
        (t) => t.scheduledDate === today || t.explicitDeadline === today
      ).length,
      upcoming: active.filter(
        (t) =>
          t.scheduledDate > today ||
          (t.explicitDeadline !== null && t.explicitDeadline > today)
      ).length,
      overdue: active.filter((t) => isTaskOverdue(t, today)).length,
      completed: tasks.filter((t) => t.status === "completed").length,
      rolloverEligible: active.filter((t) => isEligibleForRollover(t, today))
        .length,
    };
  }, [tasks, today]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter === "today") {
        if (t.status === "completed") return false;
        if (t.scheduledDate !== today && t.explicitDeadline !== today)
          return false;
      } else if (filter === "upcoming") {
        if (t.status === "completed") return false;
        const isUp =
          t.scheduledDate > today ||
          (t.explicitDeadline !== null && t.explicitDeadline > today);
        if (!isUp) return false;
      } else if (filter === "overdue") {
        if (!isTaskOverdue(t, today)) return false;
      } else if (filter === "completed") {
        if (t.status !== "completed") return false;
      }

      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }

      if (q) {
        const hay = `${t.title} ${t.description} ${t.assignedPerson ?? ""} ${t.sourceMeeting} ${t.notes ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [tasks, filter, priorityFilter, search, today]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      await onCreateTask({
        title: newTitle.trim(),
        description: newDescription.trim() || newTitle.trim(),
        assignedPerson: newOwner.trim() || null,
        priority: newPriority,
        scheduledDate: newScheduledDate || today,
        explicitDeadline: newDueDate.trim() || null,
        notes: newNotes.trim(),
      });
      setNewTitle("");
      setNewDescription("");
      setNewOwner(userIdentity);
      setNewPriority("medium");
      setNewScheduledDate(today);
      setNewDueDate("");
      setNewNotes("");
      setShowNewModal(false);
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!deletingTask) return;
    setDeleting(true);
    try {
      await onDeleteTask(deletingTask.id);
      setDeletingTask(null);
    } finally {
      setDeleting(false);
    }
  }

  const filterTabs: Array<{ id: TaskFilter; label: string; count: number }> = [
    { id: "all", label: "All Tasks", count: counts.all },
    { id: "today", label: "Today", count: counts.today },
    { id: "upcoming", label: "Upcoming", count: counts.upcoming },
    { id: "overdue", label: "Overdue", count: counts.overdue },
    { id: "completed", label: "Completed", count: counts.completed },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--mf-text)]">
            My Tasks
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Explicit deadlines (<code className="text-xs">due_date</code>) and
            work plans (<code className="text-xs">scheduled_date</code>) stay
            strictly separated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRunRollover}
            disabled={rollingOver}
            className="mf-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium sm:text-sm"
          >
            <RefreshCw
              className={`h-4 w-4 ${rollingOver ? "animate-spin" : ""}`}
            />
            Carry Over{counts.rolloverEligible > 0 ? ` (${counts.rolloverEligible})` : ""}
          </button>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            New Task
          </button>
        </div>
      </div>

      {/* Filter Bar + Search */}
      <div className="mf-card p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)] border border-[var(--mf-accent-border)]"
                      : "text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)] border border-transparent"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      tab.id === "overdue" && tab.count > 0
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-[var(--mf-bg-subtle)] text-[var(--mf-text-muted)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mf-text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks, owners, meetings..."
                className="mf-input w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as TaskPriority | "all")
              }
              aria-label="Filter by priority"
              className="mf-input px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="mf-card p-12 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-[var(--mf-text-muted)]" />
          <h3 className="mt-3 text-sm font-semibold text-[var(--mf-text)]">
            No tasks match this view
          </h3>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            Try switching filters, clearing search, or creating a new task.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const overdue = isTaskOverdue(task, today);
            const completed = task.status === "completed";
            return (
              <div
                key={task.id}
                className={`mf-card mf-card-hover p-4 ${
                  overdue ? "border-rose-500/35" : ""
                } ${completed ? "opacity-75" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateTask(task.id, {
                          status: completed ? "pending" : "completed",
                        })
                      }
                      className={`mt-0.5 shrink-0 transition ${
                        completed
                          ? "text-emerald-400 hover:text-[var(--mf-text-muted)]"
                          : "text-[var(--mf-text-muted)] hover:text-emerald-400"
                      }`}
                      aria-label={
                        completed
                          ? `Reopen "${task.title}"`
                          : `Mark "${task.title}" complete`
                      }
                    >
                      {completed ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={`text-sm font-semibold ${
                            completed
                              ? "line-through text-[var(--mf-text-muted)]"
                              : "text-[var(--mf-text)]"
                          }`}
                        >
                          {task.title}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PRIORITY_STYLE[task.priority]}`}
                        >
                          {task.priority}
                        </span>
                        <span className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--mf-text-secondary)]">
                          {STATUS_LABEL[task.status]}
                        </span>
                        {task.carryForwardCount > 0 && !completed && (
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                            Carried over ×{task.carryForwardCount}
                          </span>
                        )}
                        {!task.confirmed && (
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateTask(task.id, { confirmed: true })
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mf-accent-text)] hover:brightness-110"
                          >
                            <Check className="h-3 w-3" /> Confirm
                          </button>
                        )}
                      </div>

                      {task.description && task.description !== task.title && (
                        <p className="mt-1 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                          {task.description}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--mf-text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
                          Scheduled:{" "}
                          <strong className="font-medium text-[var(--mf-text-secondary)] tabular-nums">
                            {task.scheduledDate}
                          </strong>
                        </span>

                        {task.explicitDeadline ? (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              overdue ? "font-semibold text-rose-400" : ""
                            }`}
                          >
                            {overdue ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 text-amber-400" />
                            )}
                            Due:{" "}
                            <span className="tabular-nums">
                              {task.explicitDeadline}
                            </span>
                            {overdue ? " (Overdue)" : ""}
                          </span>
                        ) : (
                          <span className="text-[var(--mf-text-muted)]/80">
                            No explicit deadline
                          </span>
                        )}

                        {task.assignedPerson && (
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5" />
                            {task.assignedPerson}
                          </span>
                        )}

                        {task.sourceMeetingId ? (
                          <button
                            type="button"
                            onClick={() => onOpenMeeting(task.sourceMeetingId!)}
                            className="inline-flex items-center gap-1 text-[var(--mf-accent-text)] hover:underline"
                          >
                            <Video className="h-3.5 w-3.5" />
                            {task.sourceMeeting}
                          </button>
                        ) : (
                          <span>{task.sourceMeeting}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Inline Actions */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={task.priority}
                      onChange={(e) =>
                        void onUpdateTask(task.id, {
                          priority: e.target.value as TaskPriority,
                        })
                      }
                      aria-label={`Change priority for ${task.title}`}
                      className="mf-input hidden px-2 py-1 text-[11px] sm:block"
                    >
                      <option value="urgent">Urgent</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setEditingTask(task)}
                      className="rounded-lg p-1.5 text-[var(--mf-text-muted)] transition hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
                      aria-label={`Edit "${task.title}"`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTask(task)}
                      className="rounded-lg p-1.5 text-[var(--mf-text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Delete "${task.title}"`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Task Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Create new task"
        >
          <div className="mf-card w-full max-w-lg p-6">
            <div className="flex items-center justify-between border-b border-[var(--mf-border)] pb-3.5">
              <h2 className="text-base font-semibold text-[var(--mf-text)]">
                Create Task
              </h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-lg p-1 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Send Q3 roadmap follow-up to design team"
                  className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Context or acceptance criteria..."
                  className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) =>
                      setNewPriority(e.target.value as TaskPriority)
                    }
                    className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                  >
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                    Owner
                  </label>
                  <input
                    type="text"
                    value={newOwner}
                    onChange={(e) => setNewOwner(e.target.value)}
                    placeholder="Optional"
                    className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                    Scheduled Date
                  </label>
                  <input
                    type="date"
                    value={newScheduledDate}
                    onChange={(e) => setNewScheduledDate(e.target.value)}
                    className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                    Explicit Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                  Notes
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-[var(--mf-border)] pt-4">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="mf-btn-secondary px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="mf-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <TaskEditModal
          task={editingTask}
          onClose={() => setEditingTask(null)}
          onSave={(patch) => onUpdateTask(editingTask.id, patch)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deletingTask)}
        title="Delete task?"
        description={
          deletingTask
            ? `Permanently delete "${deletingTask.title}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete Task"
        danger
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingTask(null)}
      />
    </div>
  );
}
