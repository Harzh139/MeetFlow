"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Crown,
  Handshake,
  ShieldAlert,
  Users,
} from "lucide-react";
import type {
  CommitmentRecord,
  CommitmentStatus,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";
import { computeTribalChiefCommandData } from "@/lib/legends";
import { isTaskOverdue } from "@/lib/rollover";

interface TribalChiefCommandCentreProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  onToggleTask: (task: TaskRecord) => Promise<void>;
  onUpdateCommitment: (
    id: string,
    patch: { status?: CommitmentStatus }
  ) => Promise<void>;
  onOpenMeeting: (meetingId: string) => void;
  onNavigateTasks: () => void;
  onNavigateCommitments: () => void;
}

export function TribalChiefCommandCentre({
  tasks,
  meetings,
  commitments,
  today,
  onToggleTask,
  onUpdateCommitment,
  onOpenMeeting,
  onNavigateTasks,
  onNavigateCommitments,
}: TribalChiefCommandCentreProps) {
  const data = computeTribalChiefCommandData({
    tasks,
    meetings,
    commitments,
    today,
  });

  const totalOverdue =
    data.overdueTasks.length + data.overdueCommitments.length;

  return (
    <div
      className="space-y-6 rounded-2xl border p-5 sm:p-6 arena-reveal"
      style={{
        background: "var(--legend-roman-surface)",
        borderColor: "var(--legend-roman-border)",
      }}
    >
      {/* Room Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-red-950/60 text-amber-300">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              THE TRIBAL CHIEF · OWN THE TABLE
            </div>
            <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">
              Tribal Chief&apos;s Command Centre
            </h2>
            <p className="mt-1 text-xs text-zinc-300/80">
              Accountability hub for pending commitments, overdue responsibilities, top priorities, and dependencies blocking teammates.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-red-500/40 bg-red-950/60 px-3 py-1 text-xs font-semibold text-red-200 tabular-nums">
            {totalOverdue} Overdue
          </span>
          <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 tabular-nums">
            {data.pendingCommitments.length} Commitments
          </span>
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-zinc-200 tabular-nums">
            {data.tasksBlockingOthers.length} Blocking / Shared
          </span>
        </div>
      </div>

      {/* Head of the Table Priority Spotlight */}
      {data.headOfTableTask ? (
        <div className="rounded-xl border border-amber-400/35 bg-black/45 p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                  Head of the Table · Immediate Ownership
                </span>
                <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-red-300">
                  {data.headOfTableTask.priority}
                </span>
                {isTaskOverdue(data.headOfTableTask, today) && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-500/50 bg-red-600/20 px-2 py-0.5 text-[10px] font-bold uppercase text-red-200">
                    <AlertTriangle className="h-3 w-3" /> Overdue
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-base font-bold text-white sm:text-lg">
                {data.headOfTableTask.title}
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                <span>Source: {data.headOfTableTask.sourceMeeting}</span>
                {data.headOfTableTask.explicitDeadline && (
                  <span className="font-semibold text-amber-300">
                    Due: {data.headOfTableTask.explicitDeadline}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onToggleTask(data.headOfTableTask!)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-700 to-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-md transition hover:brightness-110"
            >
              <CheckCircle2 className="h-4 w-4" />
              Claim Ownership &amp; Complete
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-amber-400/30 bg-black/30 p-4">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          <div className="text-xs text-zinc-300">
            <strong className="text-white">Table Cleared.</strong> No open tasks currently require ownership.
          </div>
        </div>
      )}

      {/* 2x2 Accountability Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Overdue Responsibilities */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              <h3 className="text-sm font-semibold text-white">
                Overdue Responsibilities
              </h3>
            </div>
            <span className="text-xs font-semibold text-red-300 tabular-nums">
              {totalOverdue}
            </span>
          </div>

          {totalOverdue === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              Zero overdue tasks or commitments. Your accountability ledger is spotless.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.overdueTasks.slice(0, 5).map((task) => (
                <li
                  key={task.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-red-500/25 bg-red-950/25 p-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleTask(task)}
                      className="mt-0.5 text-zinc-400 hover:text-emerald-400"
                      aria-label={`Complete "${task.title}"`}
                    >
                      <Circle className="h-4 w-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-red-300">
                        Due {task.explicitDeadline} · {task.sourceMeeting}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
              {data.overdueCommitments.slice(0, 3).map((c) => (
                <li
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-950/20 p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-amber-100">
                      {c.commitment}
                    </div>
                    <div className="mt-0.5 text-[11px] text-amber-300/80">
                      Commitment · Owner: {c.owner} · Due {c.expectedDeadline}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateCommitment(c.id, { status: "completed" })
                    }
                    className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    Fulfill
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 2. Pending Commitments */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Handshake className="h-4 w-4 text-amber-300" />
              <h3 className="text-sm font-semibold text-white">
                Pending Commitments
              </h3>
            </div>
            <button
              type="button"
              onClick={onNavigateCommitments}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
            >
              All Contracts <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {data.pendingCommitments.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No open commitments pending right now.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.pendingCommitments.slice(0, 5).map((c) => (
                <li
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {c.commitment}
                      </span>
                      {c.status === "at_risk" && (
                        <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-red-300">
                          At Risk
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {c.owner} · {c.sourceMeeting}
                      {c.expectedDeadline ? ` · Due ${c.expectedDeadline}` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateCommitment(c.id, { status: "completed" })
                    }
                    className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Mark Done
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3. Important Priorities */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-300" />
              <h3 className="text-sm font-semibold text-white">
                Important Priorities (Urgent &amp; High)
              </h3>
            </div>
            <button
              type="button"
              onClick={onNavigateTasks}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
            >
              Match Card <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {data.importantPriorities.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No urgent or high-priority tasks open. Focus on steady progress or proactive planning.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.importantPriorities.slice(0, 5).map((task) => (
                <li
                  key={task.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleTask(task)}
                      className="mt-0.5 text-zinc-400 hover:text-emerald-400"
                      aria-label={`Complete "${task.title}"`}
                    >
                      <Circle className="h-4 w-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-white">
                          {task.title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            task.priority === "urgent"
                              ? "border border-red-500/40 bg-red-500/15 text-red-300"
                              : "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {task.priority}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {task.sourceMeeting}
                        {task.explicitDeadline
                          ? ` · Due ${task.explicitDeadline}`
                          : ` · Planned ${task.scheduledDate}`}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 4. Tasks Blocking Others & Active Blockers */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-red-400" />
              <h3 className="text-sm font-semibold text-white">
                Tasks Blocking Others &amp; Dependencies
              </h3>
            </div>
            <span className="text-xs font-semibold text-zinc-300 tabular-nums">
              {data.tasksBlockingOthers.length + data.highImpactBlockers.length}
            </span>
          </div>

          {data.tasksBlockingOthers.length === 0 &&
          data.highImpactBlockers.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No tasks currently flagged as blocking teammates or carrying meeting blockers.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.tasksBlockingOthers.slice(0, 4).map(({ task, reason }) => (
                <li
                  key={task.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => void onToggleTask(task)}
                      className="mt-0.5 text-zinc-400 hover:text-emerald-400"
                      aria-label={`Complete "${task.title}"`}
                    >
                      <Circle className="h-4 w-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-amber-300/90">
                        {reason}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
              {data.highImpactBlockers.slice(0, 3).map((b, idx) => (
                <li
                  key={`${b.meetingId}-${idx}`}
                  className="rounded-lg border border-red-500/25 bg-red-950/20 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-200">
                      <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
                      {b.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(b.meetingId)}
                      className="text-[10px] font-semibold text-amber-300 hover:underline"
                    >
                      Open Huddle
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {b.meetingTitle} · Impact: {b.impact.toUpperCase()}
                    {b.owner ? ` · Owner: ${b.owner}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
