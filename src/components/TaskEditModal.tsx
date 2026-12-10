"use client";

import React, { useState } from "react";
import { X, Lock, Save } from "lucide-react";
import type {
  AssignmentConfidence,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from "@/types/meetflow";

interface TaskEditModalProps {
  task: TaskRecord;
  onClose: () => void;
  onSave: (
    taskId: string,
    patch: Partial<
      Pick<
        TaskRecord,
        | "title"
        | "description"
        | "assignedPerson"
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
  ) => Promise<void>;
}

export function TaskEditModal({ task, onClose, onSave }: TaskEditModalProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [assignedPerson, setAssignedPerson] = useState(
    task.assignedPerson ?? ""
  );
  const [category, setCategory] = useState<TaskCategory>(task.category);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [assignmentConfidence, setAssignmentConfidence] =
    useState<AssignmentConfidence>(task.assignmentConfidence);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [explicitDeadline, setExplicitDeadline] = useState(
    task.explicitDeadline ?? ""
  );
  const [scheduledDate, setScheduledDate] = useState(task.scheduledDate);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [disableRollover, setDisableRollover] = useState(
    Boolean(task.disableRollover)
  );
  const [fixedDate, setFixedDate] = useState(Boolean(task.fixedDate));
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave(task.id, {
        title: title.trim(),
        description: description.trim() || title.trim(),
        assignedPerson: assignedPerson.trim() || null,
        category,
        priority,
        assignmentConfidence,
        status,
        explicitDeadline: explicitDeadline.trim() || null,
        explicitDeadlineRaw:
          explicitDeadline.trim() !== (task.explicitDeadline ?? "")
            ? explicitDeadline.trim() || null
            : task.explicitDeadlineRaw,
        scheduledDate,
        notes: notes.trim(),
        disableRollover,
        fixedDate,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-task-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="edit-task-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              Edit Task
            </h2>
            <p className="text-xs text-slate-500">
              Source meeting: {task.sourceMeeting}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Task Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Assigned Person
              </label>
              <input
                type="text"
                value={assignedPerson}
                onChange={(e) => setAssignedPerson(e.target.value)}
                placeholder="Unassigned"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Owner Group
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="mine">Assigned to Me</option>
                <option value="other">Other Participant</option>
                <option value="suggested">Suggested Action</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="deferred">Deferred</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Confidence
              </label>
              <select
                value={assignmentConfidence}
                onChange={(e) =>
                  setAssignmentConfidence(
                    e.target.value as AssignmentConfidence
                  )
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Lock className="h-3.5 w-3.5 text-indigo-500" />
                Explicit Deadline (Preserved on Rollover)
              </label>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={explicitDeadline}
                  onChange={(e) => setExplicitDeadline(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {explicitDeadline && (
                  <button
                    type="button"
                    onClick={() => setExplicitDeadline("")}
                    className="rounded-lg border border-slate-200 px-2.5 text-xs text-slate-500 hover:bg-slate-50"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Scheduled Work Date
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Add personal execution notes, links, or status updates..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={disableRollover}
                onChange={(e) => setDisableRollover(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Disable daily rollover for this task
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={fixedDate}
                onChange={(e) => setFixedDate(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Fixed-date task (keep on original scheduled date)
            </label>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Supporting Transcript Context
            </div>
            <p className="mt-1 text-xs italic text-slate-700">
              &ldquo;{task.supportingContext}&rdquo;
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
