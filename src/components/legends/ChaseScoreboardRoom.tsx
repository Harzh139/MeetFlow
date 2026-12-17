"use client";

import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Flame,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import type { TaskRecord } from "@/types/meetflow";
import { computeChaseScoreboardData } from "@/lib/legends";

interface ChaseScoreboardRoomProps {
  tasks: TaskRecord[];
  today: string;
  onToggleTask: (task: TaskRecord) => Promise<void>;
  onNavigateTasks: () => void;
  onNavigateInsights: () => void;
}

export function ChaseScoreboardRoom({
  tasks,
  today,
  onToggleTask,
  onNavigateTasks,
  onNavigateInsights,
}: ChaseScoreboardRoomProps) {
  const data = computeChaseScoreboardData({ tasks, today });
  const maxDailyCompleted = Math.max(
    1,
    ...data.last7Days.map((d) => d.completed)
  );

  return (
    <div
      className="space-y-6 rounded-2xl border p-5 sm:p-6 arena-reveal"
      style={{
        background: "var(--legend-virat-surface)",
        borderColor: "var(--legend-virat-border)",
      }}
    >
      {/* Room Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-950/70 text-emerald-300">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-emerald-400">
              THE CHASE MASTER · CHASE GREATNESS
            </div>
            <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">
              The Chase Scoreboard
            </h2>
            <p className="mt-1 text-xs text-zinc-300/80">
              Real-time execution scoreboard tracking completed tasks, daily goals, consistency, active streaks, and weekly performance.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateInsights}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
        >
          Full Performance Centre <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Scoreboard Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Completed Total</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-white tabular-nums">
            {data.completedTotal}
          </div>
          <p className="mt-1 text-[11px] text-emerald-300/90">
            {data.completedToday} closed today
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Daily Target</span>
            <Target className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-400 tabular-nums">
            {data.dailyGoalPercent}%
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            {data.dailyGoalCompleted}/{data.dailyGoalTotal} today&apos;s goals
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Active Streak</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-white tabular-nums">
            {data.currentStreakDays}d
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            Best streak: {data.bestStreakDays}d
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Consistency (7d)</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-white tabular-nums">
            {data.weeklyActiveDays}/7
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            {data.onTimeRatePercent}% on-time rate
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-white/10 bg-black/35 p-4 lg:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Weekly Output</span>
            <Trophy className="h-4 w-4 text-emerald-300" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-white tabular-nums">
            {data.completedThisWeek}
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            {data.weeklyCreatedCount} created this week
          </p>
        </div>
      </div>

      {/* Main 2-Column Scoreboard Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Daily Goals Chase Progress (6 cols) */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <h3 className="text-sm font-semibold text-white">
              Today&apos;s Chase Targets
            </h3>
            <button
              type="button"
              onClick={onNavigateTasks}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:underline"
            >
              Manage Tasks <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* Progress Bar */}
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">
                {data.dailyGoalCompleted} of {data.dailyGoalTotal} completed
              </span>
              <span className="font-bold text-emerald-400 tabular-nums">
                {data.dailyGoalPercent}%
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
                style={{ width: `${data.dailyGoalPercent}%` }}
              />
            </div>
          </div>

          {data.todayTasks.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No tasks scheduled specifically for today ({today}). Schedule tasks on the Match Card to track your daily chase.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {data.todayTasks.slice(0, 6).map((task) => {
                const done = task.status === "completed";
                return (
                  <li
                    key={task.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 ${
                      done
                        ? "border-emerald-500/25 bg-emerald-950/25"
                        : "border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleTask(task)}
                        className={
                          done
                            ? "text-emerald-400"
                            : "text-zinc-400 hover:text-emerald-400"
                        }
                        aria-label={`Toggle "${task.title}"`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <span
                        className={`truncate text-xs font-medium ${
                          done ? "text-zinc-400 line-through" : "text-white"
                        }`}
                      >
                        {task.title}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-zinc-400">
                      {task.priority}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 7-Day Consistency Chart + Recent Completed (6 cols) */}
        <section className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-white/10 bg-black/35 p-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-sm font-semibold text-white">
                7-Day Consistency Momentum
              </h3>
              <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                {data.completedThisWeek} closed / 7d
              </span>
            </div>

            <div className="mt-4 grid grid-cols-7 gap-2 items-end h-28">
              {data.last7Days.map((day) => {
                const heightPct = Math.max(
                  8,
                  Math.round((day.completed / maxDailyCompleted) * 100)
                );
                const isToday = day.date === today;
                return (
                  <div
                    key={day.date}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${day.date}: ${day.completed} completed, ${day.created} created`}
                  >
                    <span className="text-[10px] font-bold text-zinc-300 tabular-nums">
                      {day.completed}
                    </span>
                    <div className="w-full max-w-[30px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          day.completed > 0
                            ? isToday
                              ? "bg-emerald-400"
                              : "bg-emerald-500/75"
                            : "bg-white/10"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-semibold ${
                        isToday ? "text-emerald-300" : "text-zinc-400"
                      }`}
                    >
                      {day.shortDay}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/35 p-4">
            <h3 className="text-sm font-semibold text-white pb-2 border-b border-white/10">
              Recent Completed Tasks
            </h3>
            {data.recentCompleted.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-400">
                Complete your first task to start building your scoreboard history.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.recentCompleted.slice(0, 4).map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0 text-zinc-200">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate">{task.title}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                      {(task.completedAt ?? task.updatedAt).slice(0, 10)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
