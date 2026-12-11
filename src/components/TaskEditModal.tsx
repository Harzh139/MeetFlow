"use client";

import React, { useState } from "react";
import { Calendar, Clock, Lock, X } from "lucide-react";
import type {
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from "@/types/meetflow";

interface TaskEditModalProps {
  task: TaskRecord;
  onClose: () => void;
  onSave: (patch: Partial<TaskRecord>) => Promise<void>;
}

export function TaskEditModal({ task, onClose, onSave }: TaskEditModalProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [assignedPerson, setAssignedPerson] = useState(task.assignedPerson ?? "");
  const [category, setCategory] = useState<TaskCategory>(task.category);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [scheduledDate, setScheduledDate] = useState(task.scheduledDate);
  const [explicitDeadline, setExplicitDeadline] = useState(
    task.explicitDeadline ?? ""
  );
  const [notes, setNotes] = useState(task.notes ?? "");
  const [disableRollover, setDisableRollover] = useState(
    Boolean(task.disableRollover)
  );
  const [fixedDate, setFixedDate] = useState(Boolean(task.fixedDate));
  const [confirmed, setConfirmed] = useState(task.confirmed);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        description: description.trim() || title.trim(),
        assignedPerson: assignedPerson.trim() || null,
        category,
        priority,
        status,
        scheduledDate,
        explicitDeadline: explicitDeadline.trim() || null,
        explicitDeadlineRaw:
          explicitDeadline.trim() !== (task.explicitDeadline ?? "")
            ? explicitDeadline.trim() || null
            : task.explicitDeadlineRaw,
        notes,
        disableRollover,
        fixedDate,
        confirmed,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Edit task"
    >
      <div className="mf-card max-h-[90vh] w-full max-w-xl overflow-y-auto p-6">
        <div className="flex items-center justify-between border-b border-[var(--mf-border)] pb-4">
          <div>
            <h3 className="text-base font-semibold text-[var(--mf-text)]">
              Edit Task
            </h3>
            <p className="mt-0.5 text-xs text-[var(--mf-text-muted)]">
              Source: {task.sourceMeeting} · Created {task.createdAt.slice(0, 10)}
              {task.completedAt ? ` · Completed ${task.completedAt.slice(0, 10)}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="deferred">Deferred</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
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
                value={assignedPerson}
                onChange={(e) => setAssignedPerson(e.target.value)}
                placeholder="Unassigned"
                className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Separate Due Date vs Scheduled Date */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3.5 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--mf-text-secondary)]">
                <Calendar className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
                Scheduled Date (Work Plan)
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="mf-input mt-1.5 w-full px-3 py-1.5 text-sm"
              />
              <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
                When you plan to work on it. Can roll over.
              </p>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--mf-text-secondary)]">
                <Clock className="h-3.5 w-3.5 text-rose-400" />
                Explicit Due Date (Deadline)
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="date"
                  value={explicitDeadline}
                  onChange={(e) => setExplicitDeadline(e.target.value)}
                  className="mf-input w-full px-3 py-1.5 text-sm"
                />
                {explicitDeadline && (
                  <button
                    type="button"
                    onClick={() => setExplicitDeadline("")}
                    className="mf-btn-secondary px-2 py-1.5 text-xs"
                    title="Clear deadline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
                Leave empty if no explicit deadline exists.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--mf-text-secondary)]">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add personal notes, links, or progress context..."
              className="mf-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--mf-text-secondary)]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={fixedDate}
                onChange={(e) => setFixedDate(e.target.checked)}
                className="rounded accent-violet-500"
              />
              <Lock className="h-3.5 w-3.5 text-[var(--mf-text-muted)]" />
              Fixed date (no rollover)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={disableRollover}
                onChange={(e) => setDisableRollover(e.target.checked)}
                className="rounded accent-violet-500"
              />
              Disable auto-rollover
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="rounded accent-violet-500"
              />
              Confirmed
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="mf-input px-2.5 py-1 text-xs"
            >
              <option value="mine">My Task</option>
              <option value="other">Delegated / Team</option>
              <option value="suggested">Suggested</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--mf-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="mf-btn-secondary px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="mf-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
