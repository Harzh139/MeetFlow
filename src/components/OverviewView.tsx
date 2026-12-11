"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Gamepad2,
  Handshake,
  ListTodo,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Video,
} from "lucide-react";
import type {
  ArcadeAllowanceStatus,
  CommitmentRecord,
  MeetingRecord,
  TaskPriority,
  TaskRecord,
} from "@/types/meetflow";
import { addCalendarDays, isEligibleForRollover, isTaskOverdue } from "@/lib/rollover";
import { computeGamificationProfile } from "@/lib/gamification";

interface OverviewViewProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  userIdentity: string;
  gamificationEnabled: boolean;
  arcadeAllowance: ArcadeAllowanceStatus | null;
  rollingOver: boolean;
  onRunRollover: () => Promise<void>;
  onToggleTask: (task: TaskRecord) => Promise<void>;
  onNavigate: (
    tab: "tasks" | "meetings" | "calendar" | "insights" | "arcade" | "settings",
    opts?: { meetingId?: string; openAnalyze?: boolean; openNewTask?: boolean }
  ) => void;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  urgent: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
  high: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
  medium: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  low: "bg-zinc-500/15 text-zinc-300 border border-zinc-500/30",
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatReadableDate(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function OverviewView({
  tasks,
  meetings,
  commitments,
  today,
  userIdentity,
  gamificationEnabled,
  arcadeAllowance,
  rollingOver,
  onRunRollover,
  onToggleTask,
  onNavigate,
}: OverviewViewProps) {
  const weekStart = addCalendarDays(today, -6);
  const threeDaysOut = addCalendarDays(today, 3);

  const openTasks = useMemo(
    () => tasks.filter((t) => t.status !== "completed"),
    [tasks]
  );
  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === "completed"),
    [tasks]
  );
  const overdueTasks = useMemo(
    () => openTasks.filter((t) => isTaskOverdue(t, today)),
    [openTasks, today]
  );
  const meetingsThisWeek = useMemo(
    () => meetings.filter((m) => m.meetingDate >= weekStart && m.meetingDate <= today),
    [meetings, weekStart, today]
  );
  const rolloverEligibleCount = useMemo(
    () => openTasks.filter((t) => isEligibleForRollover(t, today)).length,
    [openTasks, today]
  );
  const carriedOverTasks = useMemo(
    () => openTasks.filter((t) => t.carryForwardCount > 0),
    [openTasks]
  );
  const openCommitments = useMemo(
    () => commitments.filter((c) => c.status === "open" || c.status === "at_risk"),
    [commitments]
  );
  const approachingCommitments = useMemo(
    () =>
      openCommitments.filter(
        (c) => c.expectedDeadline !== null && c.expectedDeadline <= threeDaysOut
      ),
    [openCommitments, threeDaysOut]
  );

  // Today's priorities: ranked by overdue -> priority -> explicit deadline -> scheduled today
  const todaysPriorities = useMemo(() => {
    return [...openTasks]
      .sort((a, b) => {
        const aOverdue = isTaskOverdue(a, today) ? 1 : 0;
        const bOverdue = isTaskOverdue(b, today) ? 1 : 0;
        if (aOverdue !== bOverdue) return bOverdue - aOverdue;
        if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
          return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        }
        if (a.explicitDeadline && b.explicitDeadline) {
          return a.explicitDeadline.localeCompare(b.explicitDeadline);
        }
        if (a.explicitDeadline) return -1;
        if (b.explicitDeadline) return 1;
        return a.scheduledDate.localeCompare(b.scheduledDate);
      })
      .slice(0, 6);
  }, [openTasks, today]);

  // Upcoming explicit deadlines in chronological order
  const upcomingDeadlines = useMemo(() => {
    return openTasks
      .filter((t) => t.explicitDeadline !== null)
      .sort((a, b) =>
        (a.explicitDeadline ?? "").localeCompare(b.explicitDeadline ?? "")
      )
      .slice(0, 5);
  }, [openTasks]);

  // Recent meetings with task counts
  const recentMeetings = useMemo(() => {
    return [...meetings]
      .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate))
      .slice(0, 4)
      .map((m) => ({
        meeting: m,
        taskCount: tasks.filter((t) => t.sourceMeetingId === m.id).length,
      }));
  }, [meetings, tasks]);

  // Extract active blockers from recent meetings
  const recentBlockers = useMemo(() => {
    const items: Array<{
      title: string;
      impact: string;
      meetingTitle: string;
      meetingId: string;
    }> = [];
    for (const m of meetings.slice(0, 5)) {
      for (const b of m.analysis?.blockers ?? []) {
        items.push({
          title: b.title,
          impact: b.impact,
          meetingTitle: m.title,
          meetingId: m.id,
        });
      }
    }
    return items.slice(0, 3);
  }, [meetings]);

  // Dynamic, grounded daily briefing
  const dailyBriefing = useMemo(() => {
    const greeting = getGreeting();
    const highUrgentCount = openTasks.filter(
      (t) => t.priority === "urgent" || t.priority === "high"
    ).length;

    if (openTasks.length === 0) {
      return `${greeting}, ${userIdentity}! Your queue is completely clear today. Analyze a new meeting or review your upcoming week in Calendar.`;
    }

    const parts: string[] = [
      `${greeting}, ${userIdentity}! You have ${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}`,
    ];

    if (highUrgentCount > 0) {
      parts.push(
        `${highUrgentCount} ${highUrgentCount === 1 ? "is" : "are"} high priority`
      );
    }
    if (overdueTasks.length > 0) {
      parts.push(
        `${overdueTasks.length} ${overdueTasks.length === 1 ? "is" : "are"} past explicit deadline`
      );
    }
    if (approachingCommitments.length > 0) {
      parts.push(
        `${approachingCommitments.length} commitment${approachingCommitments.length === 1 ? "" : "s"} approaching deadline`
      );
    }

    if (parts.length === 1) {
      return `${parts[0]} — everything is on track with no overdue deadlines.`;
    }
    return `${parts[0]}. ${parts.slice(1).join(", ")}.`;
  }, [
    userIdentity,
    openTasks,
    overdueTasks.length,
    approachingCommitments.length,
  ]);

  // Grounded suggested next actions
  const suggestedActions = useMemo(() => {
    const actions: Array<{
      label: string;
      detail: string;
      actionLabel: string;
      onClick: () => void;
    }> = [];

    if (overdueTasks.length > 0) {
      actions.push({
        label: `Tackle "${overdueTasks[0].title}"`,
        detail: `Overdue since ${overdueTasks[0].explicitDeadline}`,
        actionLabel: "View Overdue",
        onClick: () => onNavigate("tasks"),
      });
    }
    if (rolloverEligibleCount > 0) {
      actions.push({
        label: `Roll over ${rolloverEligibleCount} unfinished task${rolloverEligibleCount === 1 ? "" : "s"}`,
        detail: "Move scheduled dates forward while preserving explicit deadlines",
        actionLabel: "Run Rollover",
        onClick: () => void onRunRollover(),
      });
    }
    if (approachingCommitments.length > 0) {
      actions.push({
        label: `Follow up on "${approachingCommitments[0].commitment}"`,
        detail: `Owner: ${approachingCommitments[0].owner}`,
        actionLabel: "Review",
        onClick: () => onNavigate("insights"),
      });
    }
    if (actions.length === 0 && todaysPriorities.length > 0) {
      actions.push({
        label: `Focus on "${todaysPriorities[0].title}"`,
        detail: `Priority: ${todaysPriorities[0].priority}`,
        actionLabel: "Open Tasks",
        onClick: () => onNavigate("tasks"),
      });
    }
    return actions.slice(0, 3);
  }, [
    overdueTasks,
    rolloverEligibleCount,
    approachingCommitments,
    todaysPriorities,
    onNavigate,
    onRunRollover,
  ]);

  const gamification = useMemo(
    () =>
      gamificationEnabled
        ? computeGamificationProfile({ tasks, meetings, commitments, today })
        : null,
    [gamificationEnabled, tasks, meetings, commitments, today]
  );

  const arcadeRemainingMins = arcadeAllowance
    ? Math.ceil(arcadeAllowance.remainingSeconds / 60)
    : 10;

  return (
    <div className="space-y-6">
      {/* Welcome & Daily Briefing Hero */}
      <section className="mf-card relative overflow-hidden p-6 sm:p-7">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-25 blur-3xl"
          style={{ background: "var(--mf-accent)" }}
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-3 py-1 text-xs font-medium text-[var(--mf-accent-text)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{formatReadableDate(today)}</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--mf-text)] sm:text-3xl">
              {getGreeting()}, {userIdentity}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mf-text-secondary)] sm:text-[15px]">
              {dailyBriefing}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {rolloverEligibleCount > 0 && (
              <button
                type="button"
                onClick={onRunRollover}
                disabled={rollingOver}
                className="mf-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium sm:text-sm"
              >
                <RefreshCw
                  className={`h-4 w-4 ${rollingOver ? "animate-spin" : ""}`}
                />
                Roll Over ({rolloverEligibleCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate("tasks", { openNewTask: true })}
              className="mf-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              New Task
            </button>
            <button
              type="button"
              onClick={() => onNavigate("meetings", { openAnalyze: true })}
              className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm"
            >
              <Sparkles className="h-4 w-4" />
              Analyze Meeting
            </button>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate("tasks")}
          className="mf-card mf-card-hover p-5 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--mf-text-secondary)]">
              Open Tasks
            </span>
            <ListTodo className="h-4 w-4 text-[var(--mf-accent-text)]" />
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-[var(--mf-text)]">
            {openTasks.length}
          </div>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            {carriedOverTasks.length > 0
              ? `${carriedOverTasks.length} carried forward`
              : "All scheduled cleanly"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("tasks")}
          className="mf-card mf-card-hover p-5 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--mf-text-secondary)]">
              Completed Tasks
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-[var(--mf-text)]">
            {completedTasks.length}
          </div>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            {tasks.length > 0
              ? `${Math.round((completedTasks.length / tasks.length) * 100)}% completion rate`
              : "No tasks yet"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("meetings")}
          className="mf-card mf-card-hover p-5 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--mf-text-secondary)]">
              Meetings This Week
            </span>
            <Video className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-[var(--mf-text)]">
            {meetingsThisWeek.length}
          </div>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            {meetings.length} total processed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("tasks")}
          className="mf-card mf-card-hover p-5 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--mf-text-secondary)]">
              Overdue Tasks
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                overdueTasks.length > 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            />
          </div>
          <div
            className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums ${
              overdueTasks.length > 0 ? "text-rose-400" : "text-[var(--mf-text)]"
            }`}
          >
            {overdueTasks.length}
          </div>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            {overdueTasks.length > 0
              ? "Past explicit deadline"
              : "No missed deadlines"}
          </p>
        </button>
      </section>

      {/* Main 2-column Intelligence Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Column: Priorities, Deadlines, Recent Meetings */}
        <div className="space-y-6 xl:col-span-7">
          {/* Today's Priorities */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Today&apos;s Priorities
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("tasks")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                All tasks <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {todaysPriorities.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-6 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                <p className="mt-2 text-sm font-medium text-[var(--mf-text)]">
                  All caught up
                </p>
                <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
                  No open tasks right now. Create one or analyze a meeting transcript.
                </p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--mf-border)]">
                {todaysPriorities.map((task) => {
                  const overdue = isTaskOverdue(task, today);
                  return (
                    <li
                      key={task.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => void onToggleTask(task)}
                          className="mt-0.5 text-[var(--mf-text-muted)] transition hover:text-emerald-400"
                          aria-label={`Mark "${task.title}" complete`}
                        >
                          <Circle className="h-4 w-4" />
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium text-[var(--mf-text)]">
                              {task.title}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PRIORITY_BADGE[task.priority]}`}
                            >
                              {task.priority}
                            </span>
                            {task.carryForwardCount > 0 && (
                              <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                                Carried ×{task.carryForwardCount}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--mf-text-muted)]">
                            <span>{task.sourceMeeting}</span>
                            {task.assignedPerson && (
                              <span>Owner: {task.assignedPerson}</span>
                            )}
                            {task.explicitDeadline && (
                              <span
                                className={
                                  overdue ? "font-medium text-rose-400" : ""
                                }
                              >
                                Due {task.explicitDeadline}
                                {overdue ? " (Overdue)" : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Upcoming Deadlines */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[var(--mf-accent-text)]" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Upcoming Deadlines
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("calendar")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                Open calendar <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--mf-text-muted)]">
                No explicit deadlines set on open tasks. MeetFlow never invents deadlines when none are mentioned.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {upcomingDeadlines.map((task) => {
                  const overdue = isTaskOverdue(task, today);
                  const isToday = task.explicitDeadline === today;
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--mf-text)]">
                          {task.title}
                        </p>
                        <p className="text-xs text-[var(--mf-text-muted)]">
                          {task.sourceMeeting}
                          {task.assignedPerson ? ` · ${task.assignedPerson}` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${
                          overdue
                            ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                            : isToday
                              ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              : "bg-[var(--mf-surface-elevated)] text-[var(--mf-text-secondary)] border border-[var(--mf-border)]"
                        }`}
                      >
                        {task.explicitDeadline}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Meeting Activity */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Recent Meeting Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("meetings")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                All meetings <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentMeetings.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-6 text-center">
                <p className="text-sm font-medium text-[var(--mf-text)]">
                  No meetings processed yet
                </p>
                <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
                  Connect Wispr Flow or analyze a transcript to extract structured work.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {recentMeetings.map(({ meeting, taskCount }) => (
                  <button
                    key={meeting.id}
                    type="button"
                    onClick={() =>
                      onNavigate("meetings", { meetingId: meeting.id })
                    }
                    className="w-full rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4 text-left transition hover:border-[var(--mf-border-strong)] hover:bg-[var(--mf-surface-hover)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--mf-text)]">
                        {meeting.title}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[var(--mf-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--mf-accent-text)]">
                          {taskCount} task{taskCount === 1 ? "" : "s"}
                        </span>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {meeting.processingStatus ?? "processed"}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                      {meeting.analysis.executiveSummary}
                    </p>
                    <div className="mt-2 flex items-center gap-3 text-[11px] text-[var(--mf-text-muted)]">
                      <span>{meeting.meetingDate}</span>
                      <span>
                        {meeting.sourceProvider === "wispr_flow"
                          ? "Wispr Flow MCP"
                          : "Manual Analysis"}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: MeetFlow Intelligence Panel + XP + Arcade Break */}
        <div className="space-y-6 xl:col-span-5">
          {/* MeetFlow Intelligence Panel */}
          <section className="mf-intelligence-panel p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)] border border-[var(--mf-accent-border)]">
                  <BrainCircuit className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                    MeetFlow Intelligence
                  </h2>
                  <p className="text-[11px] text-[var(--mf-text-muted)]">
                    Grounded in your meetings, tasks &amp; commitments
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {/* Unfinished & Carried-Over */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Unfinished &amp; Carried Over
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {carriedOverTasks.length > 0
                    ? `${carriedOverTasks.length} unfinished task${carriedOverTasks.length === 1 ? "" : "s"} have rolled forward from earlier days. Explicit deadlines remain intact.`
                    : `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} active with no carry-over backlog.`}
                </p>
              </div>

              {/* Commitments Requiring Attention */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                    <Handshake className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
                    Commitments Needing Attention
                  </div>
                  <span className="text-[11px] font-semibold tabular-nums text-[var(--mf-text-muted)]">
                    {openCommitments.length} open
                  </span>
                </div>
                {openCommitments.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--mf-text-muted)]">
                    No open commitments pending follow-up.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {openCommitments.slice(0, 3).map((c) => (
                      <li
                        key={c.id}
                        className="flex items-center justify-between gap-2 text-xs text-[var(--mf-text-secondary)]"
                      >
                        <span className="truncate">• {c.commitment}</span>
                        {c.expectedDeadline && (
                          <span className="shrink-0 font-mono text-[10px] text-amber-300">
                            {c.expectedDeadline}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Potential Blockers */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  Potential Blockers
                </div>
                {recentBlockers.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--mf-text-muted)]">
                    No unresolved blockers surfaced in recent meetings.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {recentBlockers.map((b, i) => (
                      <li
                        key={`${b.meetingId}-${i}`}
                        className="text-xs text-[var(--mf-text-secondary)]"
                      >
                        <span className="font-medium text-[var(--mf-text)]">
                          {b.title}
                        </span>{" "}
                        <span className="text-[var(--mf-text-muted)]">
                          ({b.meetingTitle})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Suggested Next Actions */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mf-text-muted)]">
                  Suggested Next Actions
                </div>
                <div className="mt-2 space-y-2">
                  {suggestedActions.map((act, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-surface-elevated)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--mf-text)]">
                          {act.label}
                        </p>
                        <p className="truncate text-[11px] text-[var(--mf-text-muted)]">
                          {act.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={act.onClick}
                        className="shrink-0 rounded-lg bg-[var(--mf-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mf-accent-text)] transition hover:brightness-110"
                      >
                        {act.actionLabel}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Optional MeetFlow XP Progress Card */}
          {gamification && (
            <section className="mf-card p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                    MeetFlow XP
                  </h2>
                </div>
                <span className="rounded-full bg-[var(--mf-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--mf-accent-text)]">
                  Lv.{gamification.level} · {gamification.levelTitle}
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between text-xs">
                <span className="font-semibold tabular-nums text-[var(--mf-text)]">
                  {gamification.totalXp} XP
                </span>
                <span className="text-[var(--mf-text-muted)] tabular-nums">
                  {gamification.xpInCurrentLevel} / {gamification.xpForNextLevel} to next level
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--mf-bg-subtle)]">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${gamification.progressPercent}%`,
                    background: "var(--mf-accent-gradient)",
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {gamification.achievements.map((a) => (
                  <span
                    key={a.id}
                    title={`${a.title}: ${a.description} (${a.progressLabel})`}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      a.unlocked
                        ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                        : "border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text-muted)]"
                    }`}
                  >
                    {a.unlocked ? "✓ " : ""}
                    {a.title}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Arcade Quick Break Card */}
          <section className="mf-card flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]">
                <Gamepad2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--mf-text)]">
                  Need a quick break?
                </h3>
                <p className="text-xs text-[var(--mf-text-muted)]">
                  {arcadeAllowance?.isExhausted
                    ? "Arcade break limit reached"
                    : `${arcadeRemainingMins} min remaining in your 2-hour window`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("arcade")}
              className="mf-btn-secondary px-3.5 py-2 text-xs font-semibold"
            >
              Open Arcade
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
