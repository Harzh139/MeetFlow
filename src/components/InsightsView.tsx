"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Flame,
  Gavel,
  Handshake,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type {
  CommitmentRecord,
  CommitmentStatus,
  MeetingRecord,
  TaskRecord,
  WeeklyAiReview,
  WeeklyInsightsMetrics,
} from "@/types/meetflow";
import { addCalendarDays, isTaskOverdue } from "@/lib/rollover";

interface InsightsViewProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  userIdentity: string;
  onCreateCommitment: (payload: {
    commitment: string;
    owner: string;
    meetingDate: string;
    expectedDeadline: string | null;
    supportingContext: string;
  }) => Promise<void>;
  onUpdateCommitment: (
    id: string,
    patch: { status?: CommitmentStatus }
  ) => Promise<void>;
  onDeleteCommitment: (id: string) => Promise<void>;
  onOpenMeeting: (meetingId: string) => void;
}

export function InsightsView({
  tasks,
  meetings,
  commitments,
  today,
  onOpenMeeting,
}: InsightsViewProps) {
  const [metrics, setMetrics] = useState<WeeklyInsightsMetrics | null>(null);
  const [review, setReview] = useState<WeeklyAiReview | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [generatingReview, setGeneratingReview] = useState(false);

  const weekStart = addCalendarDays(today, -6);

  async function loadMetrics() {
    setLoadingMetrics(true);
    try {
      const res = await fetch("/api/insights", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics ?? null);
      }
    } finally {
      setLoadingMetrics(false);
    }
  }

  async function handleGenerateWeeklyReport() {
    setGeneratingReview(true);
    try {
      const res = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.metrics) setMetrics(data.metrics);
        if (data.review) setReview(data.review);
      }
    } finally {
      setGeneratingReview(false);
    }
  }

  useEffect(() => {
    void loadMetrics();
  }, [tasks.length, meetings.length, commitments.length]);

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === "completed"),
    [tasks]
  );

  // On-time completion rate strictly computed from real completed tasks
  const onTimeRate = useMemo(() => {
    const withDue = completedTasks.filter((t) => t.explicitDeadline);
    if (withDue.length === 0) {
      return tasks.length > 0
        ? Math.round((completedTasks.length / tasks.length) * 100)
        : 100;
    }
    const onTime = withDue.filter((t) => {
      const doneDay = (t.completedAt ?? t.updatedAt).slice(0, 10);
      return doneDay <= (t.explicitDeadline ?? doneDay);
    });
    return Math.round((onTime.length / withDue.length) * 100);
  }, [completedTasks, tasks.length]);

  const commitmentsFulfilled = useMemo(
    () => commitments.filter((c) => c.status === "completed").length,
    [commitments]
  );

  const commitmentFulfillmentRate = useMemo(() => {
    if (commitments.length === 0) return 100;
    return Math.round((commitmentsFulfilled / commitments.length) * 100);
  }, [commitments.length, commitmentsFulfilled]);

  // Meeting follow-through: % of tasks originating from meetings that are completed
  const meetingFollowThroughRate = useMemo(() => {
    const meetingTasks = tasks.filter((t) => Boolean(t.sourceMeetingId));
    if (meetingTasks.length === 0) return 100;
    const done = meetingTasks.filter((t) => t.status === "completed").length;
    return Math.round((done / meetingTasks.length) * 100);
  }, [tasks]);

  // Recurring blockers from real meetings
  const recurringBlockers = useMemo(() => {
    const counts = new Map<
      string,
      { title: string; count: number; impact: string; meetings: string[] }
    >();
    for (const m of meetings) {
      for (const b of m.analysis?.blockers ?? []) {
        const key = b.title.trim().toLowerCase();
        const existing = counts.get(key);
        if (existing) {
          existing.count += 1;
          if (!existing.meetings.includes(m.title)) {
            existing.meetings.push(m.title);
          }
        } else {
          counts.set(key, {
            title: b.title,
            count: 1,
            impact: b.impact,
            meetings: [m.title],
          });
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [meetings]);

  // Captain's Call weekly decisions
  const weeklyDecisions = useMemo(() => {
    const list: Array<{
      decision: string;
      status?: string;
      owner?: string | null;
      meetingTitle: string;
      meetingId: string;
    }> = [];
    for (const m of meetings) {
      if (m.meetingDate >= weekStart && m.meetingDate <= today) {
        for (const d of m.analysis?.decisions ?? []) {
          list.push({
            decision: d.decision,
            status: d.status,
            owner: d.ownerIfMentioned,
            meetingTitle: m.title,
            meetingId: m.id,
          });
        }
      }
    }
    return list;
  }, [meetings, weekStart, today]);

  const upcomingPriorities = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== "completed")
        .filter(
          (t) =>
            t.priority === "urgent" ||
            t.priority === "high" ||
            isTaskOverdue(t, today)
        )
        .slice(0, 5),
    [tasks, today]
  );

  const maxDailyBar = useMemo(() => {
    if (!metrics?.dailyCompletions?.length) return 1;
    return Math.max(
      1,
      ...metrics.dailyCompletions.map((d) => Math.max(d.completed, d.created))
    );
  }, [metrics]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-400">
            Performance Centre · Season Scorecard
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--mf-text)]">
            Performance Centre
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Real execution metrics, on-time completion rate, weekly trends, Captain&apos;s Call decisions, and AI Season Review.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateWeeklyReport}
          disabled={generatingReview}
          className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm disabled:opacity-50"
        >
          {generatingReview ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Generate Season Report
        </button>
      </div>

      {/* Season Scorecard KPIs */}
      {loadingMetrics || !metrics ? (
        <div className="mf-card flex h-32 items-center justify-center text-sm text-[var(--mf-text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Computing Season Scorecard...
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Completion Rate
            </span>
            <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
              {metrics.completionRatePercent}%
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              {metrics.tasksCompletedTotal} total closed
            </p>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              On-Time Rate
            </span>
            <div className="mt-2 text-2xl font-bold tabular-nums text-amber-300">
              {onTimeRate}%
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              Deadline discipline
            </p>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Completed (7d)
            </span>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--mf-text)]">
              {metrics.tasksCompletedThisWeek}
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              {metrics.tasksCarriedForwardActive} carried forward
            </p>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Contract Fulfillment
            </span>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--mf-accent-text)]">
              {commitmentFulfillmentRate}%
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              {commitmentsFulfilled}/{commitments.length} fulfilled
            </p>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Huddle Follow-Through
            </span>
            <div className="mt-2 text-2xl font-bold tabular-nums text-sky-400">
              {meetingFollowThroughRate}%
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              {metrics.meetingsThisWeek} huddles (7d)
            </p>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Overdue Tasks
            </span>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                metrics.overdueTasksCount > 0
                  ? "text-red-400"
                  : "text-emerald-400"
              }`}
            >
              {metrics.overdueTasksCount}
            </div>
            <p className="mt-0.5 text-[10px] text-[var(--mf-text-muted)]">
              Past explicit deadline
            </p>
          </div>
        </div>
      )}

      {/* Weekly Momentum Trend Chart (7-Day Real Completions vs Created) */}
      {metrics && metrics.dailyCompletions.length > 0 && (
        <section className="arena-scorecard-strip p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                7-Day Momentum Scorecard
              </h2>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-[var(--mf-text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400/70" />
                Added
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-2.5 sm:gap-4">
            {metrics.dailyCompletions.map((day) => {
              const compH = Math.max(
                4,
                Math.round((day.completed / maxDailyBar) * 96)
              );
              const createdH = Math.max(
                4,
                Math.round((day.created / maxDailyBar) * 96)
              );
              return (
                <div
                  key={day.date}
                  className="flex flex-col items-center gap-2"
                >
                  <div className="flex h-28 items-end gap-1.5">
                    <div
                      title={`${day.completed} completed on ${day.date}`}
                      className="w-3.5 rounded-t-md bg-emerald-400/90 transition-all duration-300 sm:w-4"
                      style={{ height: `${day.completed > 0 ? compH : 4}px` }}
                    />
                    <div
                      title={`${day.created} created on ${day.date}`}
                      className="w-3.5 rounded-t-md bg-amber-400/55 transition-all duration-300 sm:w-4"
                      style={{ height: `${day.created > 0 ? createdH : 4}px` }}
                    />
                  </div>
                  <div className="text-center">
                    <div className="font-mono text-[10px] font-semibold text-[var(--mf-text-secondary)]">
                      {day.date.slice(5)}
                    </div>
                    <div className="text-[10px] text-[var(--mf-text-muted)] tabular-nums">
                      {day.completed}✓
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Weekly AI Season Scorecard Panel */}
      <section className="mf-intelligence-panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Flame className="h-5 w-5 text-[var(--mf-accent-text)]" />
            <div>
              <h2 className="text-base font-semibold text-[var(--mf-text)]">
                Season Scorecard — Weekly AI Review
              </h2>
              <p className="text-xs text-[var(--mf-text-muted)]">
                Window: {weekStart} to {today} · Strictly grounded in recorded tasks, decisions, and Player Contracts
              </p>
            </div>
          </div>
          {review && (
            <span className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-1 font-mono text-[11px] text-[var(--mf-text-secondary)]">
              {review.modelUsed}
            </span>
          )}
        </div>

        {review ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-[var(--mf-text)]">
              {review.summary}
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  Key Wins &amp; Observations
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {review.observations.map((obs, i) => (
                    <li key={i}>• {obs}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
                  Captain&apos;s Adjustments
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {review.suggestedImprovements.map((imp, i) => (
                    <li key={i}>• {imp}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-4 sm:flex-row sm:items-center">
            <p className="text-xs text-[var(--mf-text-secondary)]">
              Generate your grounded Season Scorecard to synthesize wins, Captain&apos;s Calls, pending contracts, and next-week focus.
            </p>
            <button
              type="button"
              onClick={handleGenerateWeeklyReport}
              disabled={generatingReview}
              className="mf-btn-secondary shrink-0 px-3 py-1.5 text-xs font-semibold"
            >
              Generate Now
            </button>
          </div>
        )}
      </section>

      {/* Captain's Call Decisions, Upcoming Main Events, Recurring Blockers */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="mf-card p-5 xl:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
              <Gavel className="h-4 w-4 text-amber-300" />
              Captain&apos;s Call — Decisions This Week ({weeklyDecisions.length})
            </h2>
            <Handshake className="h-4 w-4 text-[var(--mf-text-muted)]" />
          </div>
          {weeklyDecisions.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--mf-text-muted)]">
              No decisions recorded in Team Huddles this week.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {weeklyDecisions.slice(0, 6).map((d, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-1 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--mf-text)]">
                      {d.decision}
                    </p>
                    {d.owner && (
                      <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
                        Owner: {d.owner}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMeeting(d.meetingId)}
                    className="shrink-0 text-[11px] font-medium text-[var(--mf-accent-text)] hover:underline"
                  >
                    {d.meetingTitle}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6 xl:col-span-5">
          {/* Upcoming Main Event Priorities */}
          <section className="mf-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
              <BarChart3 className="h-4 w-4 text-amber-400" />
              Main Event Queue ({upcomingPriorities.length})
            </h2>
            {upcomingPriorities.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                No urgent, high-priority, or overdue tasks pending.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs text-[var(--mf-text-secondary)]">
                {upcomingPriorities.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-2"
                  >
                    <span className="truncate font-medium text-[var(--mf-text)]">
                      {t.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-amber-300">
                      {t.explicitDeadline ?? t.priority}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recurring Blockers */}
          <section className="mf-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-red-400" />
                <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                  Recurring Blockers
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void loadMetrics()}
                className="rounded-lg p-1 text-[var(--mf-text-muted)] hover:text-[var(--mf-text)]"
                aria-label="Refresh metrics"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            {recurringBlockers.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-5 text-center">
                <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-400" />
                <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
                  No recurring blockers detected across processed huddles.
                </p>
              </div>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {recurringBlockers.map((b, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-red-500/25 bg-red-500/10 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-red-200">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {b.title}
                      </span>
                      <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-200">
                        {b.count}×
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--mf-text-secondary)]">
                      Mentioned in: {b.meetings.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
