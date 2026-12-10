"use client";

import React, { useMemo } from "react";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FastForward,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { TaskRecord } from "@/types/meetflow";
import { isEligibleForRollover, isTaskOverdue } from "@/lib/rollover";

interface RolloverViewProps {
  tasks: TaskRecord[];
  today: string;
  rollingOver: boolean;
  onRunRollover: (targetDate?: string) => Promise<void>;
  onMarkComplete: (taskId: string) => Promise<void>;
}

function getNextDay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function RolloverView({
  tasks,
  today,
  rollingOver,
  onRunRollover,
  onMarkComplete,
}: RolloverViewProps) {
  const tomorrow = useMemo(() => getNextDay(today), [today]);

  const eligibleToday = useMemo(
    () => tasks.filter((t) => isEligibleForRollover(t, today)),
    [tasks, today]
  );

  const carriedTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.carryForwardCount > 0)
        .sort((a, b) => b.carryForwardCount - a.carryForwardCount),
    [tasks]
  );

  const totalCarryEvents = useMemo(
    () => tasks.reduce((sum, t) => sum + t.carryForwardCount, 0),
    [tasks]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daily Rollover & Carry-Forward Tracker
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Unfinished tasks roll forward onto your active workday while
            explicit deadlines remain strictly locked.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onRunRollover(today)}
            disabled={rollingOver}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${rollingOver ? "animate-spin" : ""}`}
            />
            Roll Over to Today ({today})
          </button>
          <button
            type="button"
            onClick={() => onRunRollover(tomorrow)}
            disabled={rollingOver}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-60"
            title="Simulates tomorrow's daily rollover so you can verify carry-forward tracking and explicit deadline preservation"
          >
            <FastForward className="h-4 w-4 text-amber-600" />
            Simulate Next Day ({tomorrow})
          </button>
        </div>
      </div>

      {/* Policy Guarantee Cards */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
            <CalendarClock className="h-4 w-4" />
            Pending Rollover Today
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {eligibleToday.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Unfinished tasks scheduled prior to {today}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <RefreshCw className="h-4 w-4" />
            Total Carry-Forward Events
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {totalCarryEvents}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Across {carriedTasks.length} tracked task
            {carriedTasks.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            Explicit Deadline Protection
          </div>
          <div className="mt-2 text-sm font-bold text-emerald-950">
            100% Preserved
          </div>
          <p className="mt-1 text-xs text-emerald-800/80">
            Rollover updates only <code className="font-mono">scheduledDate</code>{" "}
            — never <code className="font-mono">explicitDeadline</code>.
          </p>
        </div>
      </div>

      {/* Queue awaiting rollover */}
      {eligibleToday.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <h2 className="text-sm font-bold text-amber-950">
            Ready to Roll Forward to Today ({eligibleToday.length})
          </h2>
          <div className="mt-3 space-y-2.5">
            {eligibleToday.map((task) => (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white p-3.5"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {task.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>Scheduled: {task.scheduledDate}</span>
                    <ArrowRight className="h-3 w-3 text-amber-600" />
                    <span className="font-semibold text-indigo-700">
                      {today}
                    </span>
                    {task.explicitDeadline && (
                      <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800">
                        <Lock className="h-3 w-3" />
                        Explicit Due: {task.explicitDeadline} (preserved)
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onMarkComplete(task.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Mark Done
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Carried-Forward Ledger */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900">
          Carry-Forward History Ledger ({carriedTasks.length})
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Tracks how many times each task has been carried forward across days.
        </p>

        {carriedTasks.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
            No tasks have been carried forward yet. Use &ldquo;Roll Over to
            Today&rdquo; or &ldquo;Simulate Next Day&rdquo; to test daily
            rollover.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {carriedTasks.map((task) => {
              const overdue = isTaskOverdue(task, today);
              return (
                <div
                  key={task.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {task.title}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            task.carryForwardCount >= 3
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          Carried {task.carryForwardCount}×
                        </span>
                        {task.status === "completed" && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Completed
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>Owner: {task.assignedPerson ?? "Unassigned"}</span>
                        <span>Current Scheduled Date: {task.scheduledDate}</span>
                        {task.explicitDeadline ? (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              overdue ? "text-rose-700" : "text-indigo-700"
                            }`}
                          >
                            <Lock className="h-3 w-3" />
                            Explicit Deadline: {task.explicitDeadline}
                            {overdue ? " (Overdue)" : " (Preserved)"}
                          </span>
                        ) : (
                          <span>No explicit deadline</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {task.rolloverHistory.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-500">
                        Rollover trail:
                      </span>
                      {task.rolloverHistory.map((ev, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono"
                        >
                          {ev.fromDate} → {ev.toDate}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
