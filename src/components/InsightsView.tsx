"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Gavel,
  Handshake,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Video,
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
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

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

const COMMITMENT_STATUS_BADGE: Record<CommitmentStatus, string> = {
  open: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  at_risk: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
  completed: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
  dismissed: "bg-zinc-500/15 text-zinc-400 border border-zinc-500/30",
};

export function InsightsView({
  tasks,
  meetings,
  commitments,
  today,
  userIdentity,
  onCreateCommitment,
  onUpdateCommitment,
  onDeleteCommitment,
  onOpenMeeting,
}: InsightsViewProps) {
  const [metrics, setMetrics] = useState<WeeklyInsightsMetrics | null>(null);
  const [review, setReview] = useState<WeeklyAiReview | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [generatingReview, setGeneratingReview] = useState(false);

  const [showAddCommitment, setShowAddCommitment] = useState(false);
  const [newCommitment, setNewCommitment] = useState("");
  const [newOwner, setNewOwner] = useState(userIdentity);
  const [newDeadline, setNewDeadline] = useState("");
  const [savingCommitment, setSavingCommitment] = useState(false);
  const [deletingCommitment, setDeletingCommitment] =
    useState<CommitmentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const commitmentsFulfilled = useMemo(
    () => commitments.filter((c) => c.status === "completed").length,
    [commitments]
  );

  // Aggregate frequently recurring blockers from actual meeting records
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

  // Grounded weekly decisions from meetings in last 7 days
  const weeklyDecisions = useMemo(() => {
    const list: Array<{ decision: string; meetingTitle: string; meetingId: string }> =
      [];
    for (const m of meetings) {
      if (m.meetingDate >= weekStart && m.meetingDate <= today) {
        for (const d of m.analysis?.decisions ?? []) {
          list.push({
            decision: d.decision,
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

  async function handleAddCommitmentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newCommitment.trim()) return;
    setSavingCommitment(true);
    try {
      await onCreateCommitment({
        commitment: newCommitment.trim(),
        owner: newOwner.trim() || userIdentity,
        meetingDate: today,
        expectedDeadline: newDeadline.trim() || null,
        supportingContext: "Logged manually in AI Insights",
      });
      setNewCommitment("");
      setNewDeadline("");
      setShowAddCommitment(false);
    } finally {
      setSavingCommitment(false);
    }
  }

  async function confirmDeleteCommitment() {
    if (!deletingCommitment) return;
    setDeleting(true);
    try {
      await onDeleteCommitment(deletingCommitment.id);
      setDeletingCommitment(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--mf-text)]">
            AI Insights
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Grounded productivity analytics, commitment tracking, recurring blockers, and weekly AI summary.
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
          Generate Weekly AI Report
        </button>
      </div>

      {/* Productivity KPIs */}
      {loadingMetrics || !metrics ? (
        <div className="mf-card flex h-32 items-center justify-center text-sm text-[var(--mf-text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Computing workspace metrics...
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Completed (7d)
            </span>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-emerald-400">
              {metrics.tasksCompletedThisWeek}
            </div>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Carried Over
            </span>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-amber-300">
              {metrics.tasksCarriedForwardActive}
            </div>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Meetings (7d)
            </span>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-sky-400">
              {metrics.meetingsThisWeek}
            </div>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Commitments Kept
            </span>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--mf-accent-text)]">
              {commitmentsFulfilled}
            </div>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Overdue Tasks
            </span>
            <div
              className={`mt-2 text-2xl font-semibold tabular-nums ${
                metrics.overdueTasksCount > 0 ? "text-rose-400" : "text-[var(--mf-text)]"
              }`}
            >
              {metrics.overdueTasksCount}
            </div>
          </div>
          <div className="mf-card p-4">
            <span className="text-[11px] font-medium text-[var(--mf-text-secondary)]">
              Completion Rate
            </span>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[var(--mf-text)]">
              {metrics.completionRatePercent}%
            </div>
          </div>
        </div>
      )}

      {/* Weekly AI Summary Panel */}
      <section className="mf-intelligence-panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[var(--mf-accent-text)]" />
            <div>
              <h2 className="text-base font-semibold text-[var(--mf-text)]">
                Weekly Intelligence Report
              </h2>
              <p className="text-xs text-[var(--mf-text-muted)]">
                Window: {weekStart} to {today} · Strictly grounded in recorded tasks, decisions, and commitments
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
                  Key Accomplishments &amp; Observations
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                  {review.observations.map((obs, i) => (
                    <li key={i}>• {obs}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/80 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
                  Recommended Next Steps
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
              Click &ldquo;Generate Weekly AI Report&rdquo; to synthesize your weekly accomplishments, decisions, pending commitments, and upcoming priorities.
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

        {/* Structured Weekly Snapshot: Decisions & Upcoming Priorities */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/70 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mf-text)]">
              <Gavel className="h-3.5 w-3.5 text-emerald-400" />
              Important Decisions This Week ({weeklyDecisions.length})
            </h3>
            {weeklyDecisions.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
                No finalized decisions recorded in meetings this week.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--mf-text-secondary)]">
                {weeklyDecisions.slice(0, 4).map((d, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    <span>• {d.decision}</span>
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(d.meetingId)}
                      className="shrink-0 text-[11px] text-[var(--mf-accent-text)] hover:underline"
                    >
                      {d.meetingTitle}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)]/70 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mf-text)]">
              <BarChart3 className="h-3.5 w-3.5 text-amber-400" />
              Upcoming High-Priority Focus ({upcomingPriorities.length})
            </h3>
            {upcomingPriorities.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
                No urgent, high-priority, or overdue tasks pending.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--mf-text-secondary)]">
                {upcomingPriorities.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">• {t.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-amber-300">
                      {t.explicitDeadline ?? t.priority}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Two-Column: Commitment Tracking + Recurring Blockers */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Commitment Tracking */}
        <section className="mf-card p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Handshake className="h-4 w-4 text-[var(--mf-accent-text)]" />
              <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                Commitment Tracking ({commitments.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCommitment((v) => !v)}
              className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Commitment
            </button>
          </div>

          {showAddCommitment && (
            <form
              onSubmit={handleAddCommitmentSubmit}
              className="mt-4 space-y-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4"
            >
              <input
                type="text"
                required
                value={newCommitment}
                onChange={(e) => setNewCommitment(e.target.value)}
                placeholder="What was promised? e.g. Share architecture review by Friday"
                className="mf-input w-full px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={newOwner}
                  onChange={(e) => setNewOwner(e.target.value)}
                  placeholder="Person responsible"
                  className="mf-input px-3 py-1.5 text-xs"
                />
                <input
                  type="date"
                  value={newDeadline}
                  onChange={(e) => setNewDeadline(e.target.value)}
                  className="mf-input px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCommitment(false)}
                  className="mf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCommitment}
                  className="mf-btn-primary px-3 py-1.5 text-xs font-semibold"
                >
                  {savingCommitment ? "Saving..." : "Save Commitment"}
                </button>
              </div>
            </form>
          )}

          {commitments.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-6 text-center text-xs text-[var(--mf-text-muted)]">
              No commitments tracked yet. Analyze a meeting or log a commitment above.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {commitments.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-medium ${
                          c.status === "completed"
                            ? "line-through text-[var(--mf-text-muted)]"
                            : "text-[var(--mf-text)]"
                        }`}
                      >
                        {c.commitment}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${COMMITMENT_STATUS_BADGE[c.status]}`}
                      >
                        {c.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-[var(--mf-text-muted)]">
                      <span>Owner: {c.owner}</span>
                      {c.sourceMeetingId ? (
                        <button
                          type="button"
                          onClick={() => onOpenMeeting(c.sourceMeetingId!)}
                          className="inline-flex items-center gap-1 text-[var(--mf-accent-text)] hover:underline"
                        >
                          <Video className="h-3 w-3" />
                          {c.sourceMeeting}
                        </button>
                      ) : (
                        <span>{c.sourceMeeting}</span>
                      )}
                      {c.expectedDeadline && (
                        <span className="font-mono">
                          Expected: {c.expectedDeadline}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={c.status}
                      onChange={(e) =>
                        void onUpdateCommitment(c.id, {
                          status: e.target.value as CommitmentStatus,
                        })
                      }
                      aria-label={`Status for ${c.commitment}`}
                      className="mf-input px-2 py-1 text-[11px]"
                    >
                      <option value="open">Open</option>
                      <option value="at_risk">At Risk</option>
                      <option value="completed">Fulfilled</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setDeletingCommitment(c)}
                      className="rounded-lg p-1.5 text-[var(--mf-text-muted)] hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label="Delete commitment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Frequently Recurring Blockers */}
        <section className="mf-card p-5 xl:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-semibold text-[var(--mf-text)]">
                Recurring Blockers
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadMetrics()}
              className="rounded-lg p-1 text-[var(--mf-text-muted)] hover:text-[var(--mf-text)]"
              aria-label="Refresh insights"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {recurringBlockers.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[var(--mf-border-strong)] p-6 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
              <p className="mt-2 text-xs text-[var(--mf-text-muted)]">
                No recurring blockers detected across processed meetings.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {recurringBlockers.map((b, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {b.title}
                    </span>
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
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

      <ConfirmDialog
        open={Boolean(deletingCommitment)}
        title="Remove commitment?"
        description={
          deletingCommitment
            ? `Delete "${deletingCommitment.commitment}" from commitment tracking?`
            : ""
        }
        confirmLabel="Remove"
        danger
        loading={deleting}
        onConfirm={confirmDeleteCommitment}
        onCancel={() => setDeletingCommitment(null)}
      />
    </div>
  );
}
