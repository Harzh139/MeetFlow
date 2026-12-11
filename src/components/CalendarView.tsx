"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  GripVertical,
} from "lucide-react";
import type { TaskRecord } from "@/types/meetflow";
import { addCalendarDays, isTaskOverdue } from "@/lib/rollover";

type CalendarMode = "day" | "week" | "month";

interface CalendarViewProps {
  tasks: TaskRecord[];
  today: string;
  onRescheduleTask: (taskId: string, newScheduledDate: string) => Promise<void>;
  onToggleTask: (task: TaskRecord) => Promise<void>;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIsoUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(iso: string): string {
  const d = parseIsoUtc(iso);
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  return addCalendarDays(iso, diff);
}

function getMonthGridDays(anchorIso: string): Array<{ iso: string; inMonth: boolean }> {
  const anchor = parseIsoUtc(anchorIso);
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();
  const firstOfMonth = toIsoUtc(new Date(Date.UTC(year, month, 1)));
  const gridStart = getMondayOfWeek(firstOfMonth);
  const days: Array<{ iso: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const iso = addCalendarDays(gridStart, i);
    const dt = parseIsoUtc(iso);
    days.push({ iso, inMonth: dt.getUTCMonth() === month });
  }
  return days;
}

export function CalendarView({
  tasks,
  today,
  onRescheduleTask,
  onToggleTask,
}: CalendarViewProps) {
  const [mode, setMode] = useState<CalendarMode>("week");
  const [anchorDate, setAnchorDate] = useState(today);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropHoverDate, setDropHoverDate] = useState<string | null>(null);

  const scheduledByDate = useMemo(() => {
    const map = new Map<string, TaskRecord[]>();
    for (const t of tasks) {
      const list = map.get(t.scheduledDate) ?? [];
      list.push(t);
      map.set(t.scheduledDate, list);
    }
    return map;
  }, [tasks]);

  const deadlinesByDate = useMemo(() => {
    const map = new Map<string, TaskRecord[]>();
    for (const t of tasks) {
      if (!t.explicitDeadline) continue;
      const list = map.get(t.explicitDeadline) ?? [];
      list.push(t);
      map.set(t.explicitDeadline, list);
    }
    return map;
  }, [tasks]);

  function stepDate(direction: -1 | 1) {
    if (mode === "day") {
      setAnchorDate((prev) => addCalendarDays(prev, direction));
    } else if (mode === "week") {
      setAnchorDate((prev) => addCalendarDays(prev, direction * 7));
    } else {
      const d = parseIsoUtc(anchorDate);
      d.setUTCMonth(d.getUTCMonth() + direction);
      setAnchorDate(toIsoUtc(d));
    }
  }

  async function handleDrop(targetDate: string) {
    setDropHoverDate(null);
    if (!draggedTaskId) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    if (!task || task.scheduledDate === targetDate) return;
    // ONLY moves scheduledDate — explicitDeadline is strictly untouched!
    await onRescheduleTask(task.id, targetDate);
  }

  const headerLabel = useMemo(() => {
    const d = parseIsoUtc(anchorDate);
    if (mode === "day") {
      return d.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
    }
    if (mode === "week") {
      const mon = getMondayOfWeek(anchorDate);
      const sun = addCalendarDays(mon, 6);
      return `${mon} — ${sun}`;
    }
    return d.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }, [anchorDate, mode]);

  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addCalendarDays(mon, i));
  }, [anchorDate]);

  const monthDays = useMemo(() => getMonthGridDays(anchorDate), [anchorDate]);

  const overdueTasks = useMemo(
    () => tasks.filter((t) => isTaskOverdue(t, today)),
    [tasks, today]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--mf-text)]">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Drag or reschedule tasks to change their{" "}
            <span className="text-[var(--mf-accent-text)] font-medium">
              scheduled work date
            </span>{" "}
            without altering explicit{" "}
            <span className="text-rose-400 font-medium">due dates</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--mf-border)] bg-[var(--mf-surface)] p-1">
            {(["day", "week", "month"] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  mode === m
                    ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                    : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-surface)] p-1">
            <button
              type="button"
              onClick={() => stepDate(-1)}
              className="rounded-lg p-1.5 text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
              aria-label="Previous"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--mf-text)] hover:bg-[var(--mf-surface-hover)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepDate(1)}
              className="rounded-lg p-1.5 text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
              aria-label="Next"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Legend & Current Range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
          <CalendarIcon className="h-4 w-4 text-[var(--mf-accent-text)]" />
          <span>{headerLabel}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--mf-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--mf-accent)]" />
            Scheduled Work Date
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Explicit Due Date
          </span>
        </div>
      </div>

      {/* Overdue Strip */}
      {overdueTasks.length > 0 && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
            <AlertTriangle className="h-4 w-4" />
            {overdueTasks.length} Overdue Task{overdueTasks.length === 1 ? "" : "s"} (Past Explicit Due Date)
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {overdueTasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2 rounded-lg border border-rose-500/25 bg-[var(--mf-surface)] px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-[var(--mf-text)]">{t.title}</span>
                <span className="font-mono text-[11px] text-rose-300">
                  due {t.explicitDeadline}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DAY VIEW */}
      {mode === "day" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="mf-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--mf-accent)]" />
              Scheduled for {anchorDate}
            </h2>
            {(scheduledByDate.get(anchorDate) ?? []).length === 0 ? (
              <p className="mt-4 text-xs text-[var(--mf-text-muted)]">
                No tasks scheduled for this date.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {(scheduledByDate.get(anchorDate) ?? []).map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-col gap-2 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleTask(task)}
                        className="mt-0.5 text-[var(--mf-text-muted)] hover:text-emerald-400"
                      >
                        {task.status === "completed" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            task.status === "completed"
                              ? "line-through text-[var(--mf-text-muted)]"
                              : "text-[var(--mf-text)]"
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-[var(--mf-text-muted)]">
                          {task.explicitDeadline
                            ? `Due: ${task.explicitDeadline}`
                            : "No explicit due date"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="text-[11px] text-[var(--mf-text-muted)]">
                        Move:
                      </label>
                      <input
                        type="date"
                        value={task.scheduledDate}
                        onChange={(e) => {
                          if (e.target.value) {
                            void onRescheduleTask(task.id, e.target.value);
                          }
                        }}
                        className="mf-input px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mf-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Explicit Deadlines on {anchorDate}
            </h2>
            {(deadlinesByDate.get(anchorDate) ?? []).length === 0 ? (
              <p className="mt-4 text-xs text-[var(--mf-text-muted)]">
                No explicit task deadlines on this date.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {(deadlinesByDate.get(anchorDate) ?? []).map((task) => (
                  <div
                    key={task.id}
                    className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--mf-text)]">
                        {task.title}
                      </span>
                      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                        {task.priority}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
                      Scheduled work date: {task.scheduledDate} · {task.sourceMeeting}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WEEK VIEW */}
      {mode === "week" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {weekDays.map((iso, idx) => {
            const sched = scheduledByDate.get(iso) ?? [];
            const due = deadlinesByDate.get(iso) ?? [];
            const isToday = iso === today;
            const isHover = dropHoverDate === iso;
            return (
              <div
                key={iso}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropHoverDate(iso);
                }}
                onDragLeave={() => setDropHoverDate(null)}
                onDrop={() => void handleDrop(iso)}
                className={`mf-card flex min-h-[260px] flex-col p-3 transition ${
                  isToday ? "border-[var(--mf-accent-border)]" : ""
                } ${isHover ? "ring-2 ring-[var(--mf-accent)]" : ""}`}
              >
                <div className="flex items-center justify-between border-b border-[var(--mf-border)] pb-2">
                  <span className="text-[11px] font-semibold uppercase text-[var(--mf-text-muted)]">
                    {WEEKDAYS[idx]}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                      isToday
                        ? "bg-[var(--mf-accent)] text-white"
                        : "text-[var(--mf-text)]"
                    }`}
                  >
                    {iso.slice(8)}
                  </span>
                </div>

                <div className="mt-2.5 flex-1 space-y-2">
                  {due.map((t) => (
                    <div
                      key={`due-${t.id}`}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/12 px-2 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-1 font-semibold text-rose-300">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span className="truncate">Due: {t.title}</span>
                      </div>
                    </div>
                  ))}

                  {sched.map((t) => (
                    <div
                      key={`sched-${t.id}`}
                      draggable
                      onDragStart={() => setDraggedTaskId(t.id)}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDropHoverDate(null);
                      }}
                      className={`group cursor-grab rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2 py-1.5 text-[11px] transition hover:border-[var(--mf-accent-border)] active:cursor-grabbing ${
                        t.status === "completed" ? "opacity-55 line-through" : ""
                      }`}
                    >
                      <div className="flex items-start gap-1">
                        <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-[var(--mf-text-muted)]" />
                        <span className="line-clamp-2 font-medium text-[var(--mf-text)]">
                          {t.title}
                        </span>
                      </div>
                      {t.explicitDeadline && (
                        <div className="mt-1 pl-4 text-[10px] text-rose-300">
                          Due {t.explicitDeadline}
                        </div>
                      )}
                    </div>
                  ))}

                  {sched.length === 0 && due.length === 0 && (
                    <p className="pt-4 text-center text-[11px] text-[var(--mf-text-muted)]/60">
                      Drop task here
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {mode === "month" && (
        <div className="mf-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase text-[var(--mf-text-muted)]"
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[var(--mf-border)]">
            {monthDays.map(({ iso, inMonth }) => {
              const sched = scheduledByDate.get(iso) ?? [];
              const due = deadlinesByDate.get(iso) ?? [];
              const isToday = iso === today;
              const isHover = dropHoverDate === iso;
              return (
                <div
                  key={iso}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHoverDate(iso);
                  }}
                  onDragLeave={() => setDropHoverDate(null)}
                  onDrop={() => void handleDrop(iso)}
                  onClick={() => {
                    setAnchorDate(iso);
                    setMode("day");
                  }}
                  className={`min-h-[96px] cursor-pointer p-2 transition hover:bg-[var(--mf-surface-hover)] ${
                    !inMonth ? "opacity-40" : ""
                  } ${isHover ? "bg-[var(--mf-accent-soft)]" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-semibold tabular-nums ${
                        isToday
                          ? "bg-[var(--mf-accent)] text-white"
                          : "text-[var(--mf-text-secondary)]"
                      }`}
                    >
                      {Number(iso.slice(8))}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {due.slice(0, 2).map((t) => (
                      <div
                        key={`mdue-${t.id}`}
                        className="truncate rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300"
                      >
                        Due: {t.title}
                      </div>
                    ))}
                    {sched.slice(0, 2).map((t) => (
                      <div
                        key={`msched-${t.id}`}
                        draggable
                        onClick={(e) => e.stopPropagation()}
                        onDragStart={() => setDraggedTaskId(t.id)}
                        className="truncate rounded bg-[var(--mf-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--mf-accent-text)]"
                      >
                        {t.title}
                      </div>
                    ))}
                    {sched.length + due.length > 4 && (
                      <div className="text-[10px] text-[var(--mf-text-muted)]">
                        +{sched.length + due.length - 4} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
