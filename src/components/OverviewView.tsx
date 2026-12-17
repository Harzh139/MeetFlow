"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Handshake,
  ListTodo,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Video,
} from "lucide-react";
import type {
  ArcadeAllowanceStatus,
  ArenaMode,
  CommitmentRecord,
  LegendId,
  LegendsCorner,
  MeetingRecord,
  TaskPriority,
  TaskRecord,
} from "@/types/meetflow";
import { addCalendarDays, isEligibleForRollover, isTaskOverdue } from "@/lib/rollover";
import { computeGamificationProfile } from "@/lib/gamification";
import { getArenaModeConfig } from "@/lib/arena-theme";
import { getLegendsCornerConfig, LEGENDS_CATALOG } from "@/lib/legends";
import {
  ArenaCrestIcon,
  HeadOfTableEmblem,
  TribalPatternOverlay,
} from "@/components/arena/ArenaGraphics";

interface OverviewViewProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  userIdentity: string;
  arenaMode: ArenaMode;
  legendsCorner?: LegendsCorner;
  gamificationEnabled: boolean;
  arcadeAllowance: ArcadeAllowanceStatus | null;
  rollingOver: boolean;
  onRunRollover: () => Promise<void>;
  onToggleTask: (task: TaskRecord) => Promise<void>;
  onOpenAssistant: () => void;
  onNavigate: (
    tab:
      | "legends"
      | "tasks"
      | "meetings"
      | "commitments"
      | "calendar"
      | "insights"
      | "championships"
      | "arcade"
      | "settings",
    opts?: {
      meetingId?: string;
      openAnalyze?: boolean;
      openNewTask?: boolean;
      legendId?: LegendId;
    }
  ) => void;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  urgent: "bg-red-500/15 text-red-300 border border-red-500/35",
  high: "bg-amber-500/15 text-amber-300 border border-amber-500/35",
  medium: "bg-emerald-500/12 text-emerald-300 border border-emerald-500/30",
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
  const d = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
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
  arenaMode,
  legendsCorner = "all_three",
  gamificationEnabled,
  arcadeAllowance,
  rollingOver,
  onRunRollover,
  onToggleTask,
  onOpenAssistant,
  onNavigate,
}: OverviewViewProps) {
  const modeConfig = getArenaModeConfig(arenaMode);
  const cornerConfig = getLegendsCornerConfig(legendsCorner);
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
    () =>
      meetings.filter(
        (m) => m.meetingDate >= weekStart && m.meetingDate <= today
      ),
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
    () =>
      commitments.filter((c) => c.status === "open" || c.status === "at_risk"),
    [commitments]
  );
  const fulfilledCommitments = useMemo(
    () => commitments.filter((c) => c.status === "completed"),
    [commitments]
  );
  const approachingCommitments = useMemo(
    () =>
      openCommitments.filter(
        (c) => c.expectedDeadline !== null && c.expectedDeadline <= threeDaysOut
      ),
    [openCommitments, threeDaysOut]
  );

  // Ranked open tasks: Overdue -> Priority -> Explicit Deadline -> Scheduled Date
  const rankedOpenTasks = useMemo(() => {
    return [...openTasks].sort((a, b) => {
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
    });
  }, [openTasks, today]);

  // Section A: Head of the Table (#1 priority task)
  const headOfTableTask = rankedOpenTasks[0] ?? null;

  // Section B: Today's Match Plan (remaining top priorities)
  const matchPlanTasks = rankedOpenTasks.slice(1, 6);

  // Section E: Recent Victories (recently completed tasks)
  const recentVictories = useMemo(() => {
    return [...completedTasks]
      .sort((a, b) =>
        (b.completedAt ?? b.updatedAt).localeCompare(
          a.completedAt ?? a.updatedAt
        )
      )
      .slice(0, 4);
  }, [completedTasks]);

  // Section F: Upcoming Main Events (deadlines)
  const upcomingDeadlines = useMemo(() => {
    return openTasks
      .filter((t) => t.explicitDeadline !== null)
      .sort((a, b) =>
        (a.explicitDeadline ?? "").localeCompare(b.explicitDeadline ?? "")
      )
      .slice(0, 5);
  }, [openTasks]);

  // Recent Team Huddles
  const recentMeetings = useMemo(() => {
    return [...meetings]
      .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate))
      .slice(0, 3)
      .map((m) => ({
        meeting: m,
        taskCount: tasks.filter((t) => t.sourceMeetingId === m.id).length,
      }));
  }, [meetings, tasks]);

  // Active blockers from recent meetings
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

  // On-time completion rate from real completed tasks
  const onTimeRate = useMemo(() => {
    const withDeadlines = completedTasks.filter((t) => t.explicitDeadline);
    if (withDeadlines.length === 0) {
      return tasks.length > 0
        ? Math.round((completedTasks.length / tasks.length) * 100)
        : 100;
    }
    const onTime = withDeadlines.filter((t) => {
      const doneDay = (t.completedAt ?? t.updatedAt).slice(0, 10);
      return doneDay <= (t.explicitDeadline ?? doneDay);
    });
    return Math.round((onTime.length / withDeadlines.length) * 100);
  }, [completedTasks, tasks.length]);

  // Grounded daily summary
  const dailyBriefing = useMemo(() => {
    const highUrgentCount = openTasks.filter(
      (t) => t.priority === "urgent" || t.priority === "high"
    ).length;

    if (openTasks.length === 0) {
      return `Your Match Card is completely clear today. Review your Team Huddles or plan upcoming milestones in Match Schedule.`;
    }

    const parts: string[] = [
      `You have ${openTasks.length} active task${openTasks.length === 1 ? "" : "s"} on the Match Card`,
    ];

    if (highUrgentCount > 0) {
      parts.push(
        `${highUrgentCount} Main Event priorit${highUrgentCount === 1 ? "y" : "ies"}`
      );
    }
    if (overdueTasks.length > 0) {
      parts.push(
        `${overdueTasks.length} past explicit deadline`
      );
    }
    if (approachingCommitments.length > 0) {
      parts.push(
        `${approachingCommitments.length} Player Contract${approachingCommitments.length === 1 ? "" : "s"} due soon`
      );
    }

    if (parts.length === 1) {
      return `${parts[0]} — everything is on schedule with zero missed deadlines.`;
    }
    return `${parts[0]}: ${parts.slice(1).join(", ")}.`;
  }, [openTasks, overdueTasks.length, approachingCommitments.length]);

  // Captain's Briefing recommended next actions
  const suggestedActions = useMemo(() => {
    const actions: Array<{
      label: string;
      detail: string;
      actionLabel: string;
      onClick: () => void;
    }> = [];

    if (overdueTasks.length > 0) {
      actions.push({
        label: `Close overdue priority: "${overdueTasks[0].title}"`,
        detail: `Original deadline: ${overdueTasks[0].explicitDeadline}`,
        actionLabel: "Open Card",
        onClick: () => onNavigate("tasks"),
      });
    }
    if (rolloverEligibleCount > 0) {
      actions.push({
        label: `Carry forward ${rolloverEligibleCount} unfinished task${rolloverEligibleCount === 1 ? "" : "s"}`,
        detail: "Updates scheduled work date while keeping explicit deadlines intact",
        actionLabel: "Roll Over",
        onClick: () => void onRunRollover(),
      });
    }
    if (approachingCommitments.length > 0) {
      actions.push({
        label: `Follow up on "${approachingCommitments[0].commitment}"`,
        detail: `Owner: ${approachingCommitments[0].owner}`,
        actionLabel: "Contracts",
        onClick: () => onNavigate("commitments"),
      });
    }
    if (actions.length === 0 && headOfTableTask) {
      actions.push({
        label: `Execute "${headOfTableTask.title}"`,
        detail: `Head of the Table · ${headOfTableTask.priority.toUpperCase()} priority`,
        actionLabel: "Match Card",
        onClick: () => onNavigate("tasks"),
      });
    }
    return actions.slice(0, 3);
  }, [
    overdueTasks,
    rolloverEligibleCount,
    approachingCommitments,
    headOfTableTask,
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

  const unlockedChampionships =
    gamification?.achievements.filter((a) => a.unlocked) ?? [];

  const arcadeRemainingMins = arcadeAllowance
    ? Math.ceil(arcadeAllowance.remainingSeconds / 60)
    : 10;

  return (
    <div className="space-y-6">
      {/* TOP SECTION: WELCOME TO THE ARENA */}
      <section className="mf-card relative overflow-hidden p-6 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "var(--mf-hero-glow)" }}
        />
        <TribalPatternOverlay className="absolute right-0 bottom-0 h-28 w-72 text-[var(--mf-accent-text)] opacity-60" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-3 py-1 text-xs font-medium text-[var(--mf-accent-text)]">
                <ArenaCrestIcon className="h-3.5 w-3.5" />
                <span>{formatReadableDate(today)}</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-110 ${modeConfig.badgeStyle}`}
                title="Switch Experience Mode in Control Room"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: modeConfig.accentHex }}
                />
                {modeConfig.name}
              </button>
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-[var(--mf-text)] sm:text-3xl">
              {getGreeting()}, {userIdentity}
            </h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-[var(--mf-accent-text)]">
              Plan like a captain. Execute like a champion.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mf-text-secondary)]">
              {dailyBriefing}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAssistant}
              className="mf-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[var(--mf-accent-text)] sm:text-sm"
            >
              <MessageSquare className="h-4 w-4" />
              Ask The Manager
            </button>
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
              New Match
            </button>
            <button
              type="button"
              onClick={() => onNavigate("meetings", { openAnalyze: true })}
              className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm"
            >
              <Sparkles className="h-4 w-4" />
              Analyze Huddle
            </button>
          </div>
        </div>
      </section>

      {/* THE LEGENDS' LOUNGE — QUICK CORNER ACCESS STRIP */}
      <section className="mf-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--mf-text)]">
                  The Legends&apos; Lounge
                </h2>
                <span className="rounded-full border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mf-accent-text)]">
                  Corner: {cornerConfig.label}
                </span>
              </div>
              <p className="text-[11px] text-[var(--mf-text-muted)]">
                {cornerConfig.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("legends")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--mf-accent-text)] hover:underline"
          >
            Enter Lounge <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {LEGENDS_CATALOG.map((legend) => {
            const isSelected = legendsCorner === legend.id;
            const Icon =
              legend.id === "tribal_chief"
                ? Crown
                : legend.id === "chase_master"
                  ? Flame
                  : Compass;
            return (
              <button
                key={legend.id}
                type="button"
                onClick={() => onNavigate("legends", { legendId: legend.id })}
                style={{
                  background: legend.palette.surface,
                  borderColor: isSelected
                    ? legend.palette.primary
                    : legend.palette.border,
                }}
                className="group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition hover:-translate-y-0.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className="h-4 w-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <div
                      className="text-[10px] font-extrabold uppercase tracking-[0.16em]"
                      style={{ color: legend.palette.primary }}
                    >
                      {legend.tagline}
                    </div>
                    <div className="truncate text-xs font-bold text-white">
                      {legend.label}
                    </div>
                  </div>
                </div>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                  style={{ color: legend.palette.primary }}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION A: HEAD OF THE TABLE (PILLAR 1 — TRIBAL CHIEF) */}
      <section className="arena-head-of-table p-5 sm:p-6">
        <TribalPatternOverlay className="absolute right-0 top-0 h-full w-80 text-amber-400 opacity-50" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <HeadOfTableEmblem className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
                  Head of the Table
                </div>
                <p className="text-[11px] text-[var(--mf-text-muted)]">
                  Your #1 non-negotiable priority — own it first
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("tasks")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:underline"
            >
              Full Match Card <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!headOfTableTask ? (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-amber-400/25 bg-black/20 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-[var(--mf-text)]">
                    Table Cleared — Zero Pending Priorities
                  </p>
                  <p className="text-xs text-[var(--mf-text-muted)]">
                    All assigned tasks are completed. Add a new Main Event task or analyze a Team Huddle.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("tasks", { openNewTask: true })}
                className="mf-btn-primary px-3.5 py-2 text-xs font-semibold"
              >
                Schedule Main Event
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-4 rounded-xl border border-amber-400/25 bg-black/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${PRIORITY_BADGE[headOfTableTask.priority]}`}
                  >
                    {headOfTableTask.priority}
                  </span>
                  <span className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-0.5 text-[10px] font-medium uppercase text-[var(--mf-text-secondary)]">
                    {headOfTableTask.status.replace("_", " ")}
                  </span>
                  {isTaskOverdue(headOfTableTask, today) && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-red-300">
                      <AlertTriangle className="h-3 w-3" /> Overdue
                    </span>
                  )}
                </div>

                <h2 className="mt-2 text-lg font-bold tracking-tight text-[var(--mf-text)]">
                  {headOfTableTask.title}
                </h2>
                {headOfTableTask.description &&
                  headOfTableTask.description !== headOfTableTask.title && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                      {headOfTableTask.description}
                    </p>
                  )}

                <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-[var(--mf-text-muted)]">
                  <span>Source: {headOfTableTask.sourceMeeting}</span>
                  <span>
                    Scheduled:{" "}
                    <strong className="font-medium text-[var(--mf-text-secondary)] tabular-nums">
                      {headOfTableTask.scheduledDate}
                    </strong>
                  </span>
                  {headOfTableTask.explicitDeadline && (
                    <span
                      className={
                        isTaskOverdue(headOfTableTask, today)
                          ? "font-semibold text-red-400"
                          : "font-semibold text-amber-300"
                      }
                    >
                      Due: {headOfTableTask.explicitDeadline}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onToggleTask(headOfTableTask)}
                  className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Claim Victory
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION C: PERFORMANCE SCORECARD (PILLAR 2 — THE CHASE) */}
      <section className="arena-scorecard-strip p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--mf-border)]">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-[var(--mf-text)]">
              Performance Scorecard — The Chase
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {gamification && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 tabular-nums">
                {gamification.weeklyActiveDays}/7 Active Days This Week
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate("insights")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
            >
              Season Scorecard <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => onNavigate("tasks")}
            className="mf-card mf-card-hover p-4 text-left"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
                Victories Completed
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-emerald-400">
              {completedTasks.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
              {onTimeRate}% on-time rate
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("tasks")}
            className="mf-card mf-card-hover p-4 text-left"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
                Active Match Card
              </span>
              <ListTodo className="h-4 w-4 text-[var(--mf-accent-text)]" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-[var(--mf-text)]">
              {openTasks.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
              {carriedOverTasks.length > 0
                ? `${carriedOverTasks.length} carried forward`
                : "Clean schedule"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("tasks")}
            className="mf-card mf-card-hover p-4 text-left"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
                Overdue
              </span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  overdueTasks.length > 0 ? "text-red-400" : "text-emerald-400"
                }`}
              />
            </div>
            <div
              className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${
                overdueTasks.length > 0 ? "text-red-400" : "text-[var(--mf-text)]"
              }`}
            >
              {overdueTasks.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
              {overdueTasks.length > 0 ? "Needs ownership" : "Zero missed"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("commitments")}
            className="mf-card mf-card-hover p-4 text-left"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
                Contracts Fulfilled
              </span>
              <Handshake className="h-4 w-4 text-amber-300" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-[var(--mf-text)]">
              {fulfilledCommitments.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
              {openCommitments.length} active pending
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("meetings")}
            className="mf-card mf-card-hover col-span-2 p-4 text-left lg:col-span-1"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
                Team Huddles (7d)
              </span>
              <Video className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-[var(--mf-text)]">
              {meetingsThisWeek.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
              {meetings.length} total logged
            </p>
          </button>
        </div>
      </section>

      {/* MAIN 2-COLUMN COMMAND GRID */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Section B (Today's Match Plan), Section F (Upcoming Main Events), Recent Huddles */}
        <div className="space-y-6 xl:col-span-7">
          {/* SECTION B: TODAY'S MATCH PLAN */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListTodo className="h-4 w-4 text-[var(--mf-accent-text)]" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Today&apos;s Match Plan
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("tasks")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                All matches <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {matchPlanTasks.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-5 text-center">
                <p className="text-xs text-[var(--mf-text-muted)]">
                  {headOfTableTask
                    ? "Your Head of the Table task is your sole open priority right now."
                    : "No remaining tasks on today's Match Plan."}
                </p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--mf-border)]">
                {matchPlanTasks.map((task) => {
                  const overdue = isTaskOverdue(task, today);
                  const isMainEvent =
                    task.priority === "urgent" || task.priority === "high";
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
                            {isMainEvent && (
                              <span className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                                Main Event
                              </span>
                            )}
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
                            {task.explicitDeadline && (
                              <span
                                className={
                                  overdue ? "font-medium text-red-400" : ""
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

          {/* SECTION F: UPCOMING MAIN EVENTS */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-amber-300" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Upcoming Main Events &amp; Deadlines
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("calendar")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                Match Schedule <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--mf-text-muted)]">
                No explicit deadlines set on open tasks. MeetFlow strictly preserves only stated deadlines.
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
                          {task.assignedPerson
                            ? ` · ${task.assignedPerson}`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${
                          overdue
                            ? "border border-red-500/35 bg-red-500/15 text-red-300"
                            : isToday
                              ? "border border-amber-500/35 bg-amber-500/15 text-amber-300"
                              : "border border-[var(--mf-border)] bg-[var(--mf-surface-elevated)] text-[var(--mf-text-secondary)]"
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

          {/* RECENT TEAM HUDDLES */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Recent Team Huddles
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("meetings")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mf-accent-text)] hover:underline"
              >
                All huddles <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentMeetings.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-6 text-center">
                <p className="text-sm font-medium text-[var(--mf-text)]">
                  No Team Huddles processed yet
                </p>
                <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
                  Connect Wispr Flow or analyze a transcript to extract Captain&apos;s Calls and Action Items.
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
                    className="w-full rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4 text-left transition hover:border-[var(--mf-accent-border)] hover:bg-[var(--mf-surface-hover)]"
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
                          {meeting.analysis.decisions.length} call
                          {meeting.analysis.decisions.length === 1 ? "" : "s"}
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

        {/* RIGHT COLUMN (5 cols): Section D (Captain's Briefing), Section E (Recent Victories), Entertainment Zone */}
        <div className="space-y-6 xl:col-span-5">
          {/* SECTION D: CAPTAIN'S BRIEFING (PILLAR 3 — MS DHONI) */}
          <section className="mf-intelligence-panel p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]">
                  <BrainCircuit className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                    Captain&apos;s Briefing
                  </h2>
                  <p className="text-[11px] text-[var(--mf-text-muted)]">
                    Calm strategy grounded in live MeetFlow records
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-3.5">
              {/* Unfinished & Carried-Over */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/85 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Unfinished &amp; Carried Over
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {carriedOverTasks.length > 0
                    ? `${carriedOverTasks.length} unfinished task${carriedOverTasks.length === 1 ? "" : "s"} rolled forward from earlier days. Explicit deadlines remain untouched.`
                    : `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} active with zero carry-over backlog.`}
                </p>
              </div>

              {/* Player Contracts Needing Attention */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/85 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                    <Handshake className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
                    Player Contracts Pending
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate("commitments")}
                    className="text-[11px] font-semibold tabular-nums text-[var(--mf-accent-text)] hover:underline"
                  >
                    {openCommitments.length} open
                  </button>
                </div>
                {openCommitments.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--mf-text-muted)]">
                    All commitments honored — zero pending follow-ups.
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

              {/* Active Blockers */}
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/85 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mf-text)]">
                  <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
                  Active Blockers
                </div>
                {recentBlockers.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--mf-text-muted)]">
                    No unresolved blockers surfaced in recent huddles.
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

              {/* Strategy Board: Recommended Next Plays */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mf-text-muted)]">
                  Strategy Board — Next Plays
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

          {/* SECTION E: RECENT VICTORIES & CHAMPIONSHIPS (PILLAR 4 — THE MAIN EVENT) */}
          <section className="arena-main-event-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-300" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Recent Victories
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("championships")}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:underline"
              >
                Trophy Room <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentVictories.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                Complete tasks on your Match Card to record your first Arena victories.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {recentVictories.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate font-medium text-[var(--mf-text)]">
                        {t.title}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-amber-300">
                      {t.priority}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {gamification && (
              <div className="mt-4 border-t border-[var(--mf-border)] pt-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--mf-text)]">
                    Level {gamification.level} · {gamification.levelTitle}
                  </span>
                  <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                    {gamification.totalXp} XP · {unlockedChampionships.length}/
                    {gamification.achievements.length} Titles
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--mf-bg-subtle)]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${gamification.progressPercent}%`,
                      background: "var(--mf-accent-gradient)",
                    }}
                  />
                </div>
                {unlockedChampionships.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {unlockedChampionships.slice(0, 3).map((ach) => (
                      <span
                        key={ach.id}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
                      >
                        <Award className="h-3 w-3" />
                        {ach.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ENTERTAINMENT ZONE QUICK CARD */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mf-border-strong)] bg-[var(--mf-bg-subtle)] text-[var(--mf-accent-text)]">
                  <Gamepad2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                    Entertainment Zone
                  </h2>
                  <p className="text-xs text-[var(--mf-text-muted)]">
                    {arcadeAllowance?.isExhausted
                      ? "Break allowance cooling down"
                      : `${arcadeRemainingMins} min break allowance available`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("arcade")}
                className="mf-btn-secondary px-3 py-1.5 text-xs font-semibold"
              >
                Enter Zone
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
