"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Handshake,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { WeeklyAiReview, WeeklyInsightsMetrics } from "@/types/meetflow";

export function WeeklyInsightsView() {
  const [metrics, setMetrics] = useState<WeeklyInsightsMetrics | null>(null);
  const [review, setReview] = useState<WeeklyAiReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingReview, setGeneratingReview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/insights", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load insights");
        if (active) setMetrics(data.metrics);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load insights");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  async function handleGenerateReview() {
    setGeneratingReview(true);
    setError(null);
    try {
      const res = await fetch("/api/insights", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate review");
      setMetrics(data.metrics);
      setReview(data.review);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate review");
    } finally {
      setGeneratingReview(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Calculating weekly productivity insights...
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error || "Unable to load insights."}
      </div>
    );
  }

  const maxDaily = Math.max(
    1,
    ...metrics.dailyCompletions.map((d) => Math.max(d.completed, d.created))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Weekly Productivity Insights
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Window: {metrics.weekStart} to {metrics.weekEnd} ({metrics.timezone})
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateReview}
          disabled={generatingReview}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
        >
          {generatingReview ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Generate AI Weekly Review
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Completed (7d)
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.tasksCompletedThisWeek}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.completionRatePercent}% overall completion rate
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <RefreshCw className="h-4 w-4" />
            Carried Forward
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.tasksCarriedForwardActive}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.totalCarryForwardEvents} total rollover events
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
            <AlertTriangle className="h-4 w-4" />
            Overdue Tasks
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.overdueTasksCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.pendingTasksCount} total active tasks
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <BarChart3 className="h-4 w-4" />
            Meeting Workload
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.tasksCreatedFromMeetingsTotal}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Avg {metrics.avgTasksPerMeeting} tasks / meeting ({metrics.meetingsThisWeek} this week)
          </div>
        </div>
      </div>

      {/* AI Weekly Review */}
      {review && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              AI Weekly Review
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] text-slate-600">
              {review.modelUsed}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-800">
            {review.summary}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-indigo-100 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Grounded Observations
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                {review.observations.map((obs, idx) => (
                  <li key={idx}>• {obs}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-indigo-100 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Suggested Improvements
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                {review.suggestedImprovements.map((imp, idx) => (
                  <li key={idx}>• {imp}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 7-Day Activity & Commitments */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            7-Day Task Activity (Created vs. Completed)
          </h2>
          <div className="mt-4 space-y-2.5">
            {metrics.dailyCompletions.map((day) => (
              <div key={day.date} className="grid grid-cols-12 items-center gap-2 text-xs">
                <span className="col-span-3 font-mono text-slate-500">{day.date.slice(5)}</span>
                <div className="col-span-7 flex flex-col gap-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-500"
                      style={{ width: `${(day.created / maxDaily) * 100}%` }}
                    />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${(day.completed / maxDaily) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="col-span-2 text-right font-mono text-[11px] text-slate-600">
                  +{day.created} / ✓{day.completed}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {/* Outstanding Commitments Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Handshake className="h-4 w-4 text-amber-600" />
              Outstanding Commitments
            </div>
            <div className="mt-3 flex items-baseline gap-4">
              <span className="text-3xl font-bold text-slate-900">
                {metrics.outstandingCommitmentsCount}
              </span>
              <span className="text-xs text-slate-500">
                {metrics.approachingCommitmentsCount} approaching or past expected deadline
              </span>
            </div>
          </div>

          {/* Repeatedly Delayed Tasks */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-rose-600" />
              Repeatedly Delayed Tasks (2+ Rollovers)
            </div>
            {metrics.repeatedlyDelayedTasks.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No tasks have been carried forward 2 or more times.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {metrics.repeatedlyDelayedTasks.slice(0, 5).map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800">
                        {t.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.sourceMeeting}
                        {t.explicitDeadline ? ` • Due ${t.explicitDeadline}` : ""}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                      {t.carryForwardCount}×
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
