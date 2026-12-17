"use client";

import React, { useEffect, useMemo } from "react";
import { AlertTriangle, CheckCircle2, FastForward, Sparkles, X } from "lucide-react";
import type {
  CommitmentRecord,
  LegendId,
  LegendsCorner,
  MeetingRecord,
  TaskPriority,
  TaskRecord,
} from "@/types/meetflow";
import {
  computeCaptainsStrategyData,
  computeChaseScoreboardData,
  computeTribalChiefCommandData,
  LEGENDS_DISCLAIMER,
} from "@/lib/legends";
import { isTaskOverdue } from "@/lib/rollover";
import { LegendCharacterCard } from "@/components/legends/LegendCharacterCard";

interface DailyEntranceOverlayProps {
  open: boolean;
  userIdentity: string;
  today: string;
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  legendsCorner: LegendsCorner;
  dailyEntranceEnabled: boolean;
  onSelectLegend: (legendId: LegendId) => void;
  onSkip: () => void;
  onToggleAutoShow: (enabled: boolean) => void;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function DailyEntranceOverlay({
  open,
  userIdentity,
  today,
  tasks,
  meetings,
  commitments,
  legendsCorner,
  dailyEntranceEnabled,
  onSelectLegend,
  onSkip,
  onToggleAutoShow,
}: DailyEntranceOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onSkip]);

  const topPriorities = useMemo(() => {
    return tasks
      .filter((t) => t.status !== "completed")
      .sort((a, b) => {
        const aOver = isTaskOverdue(a, today) ? 1 : 0;
        const bOver = isTaskOverdue(b, today) ? 1 : 0;
        if (aOver !== bOver) return bOver - aOver;
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      })
      .slice(0, 3);
  }, [tasks, today]);

  const romanData = useMemo(
    () => computeTribalChiefCommandData({ tasks, meetings, commitments, today }),
    [tasks, meetings, commitments, today]
  );
  const viratData = useMemo(
    () => computeChaseScoreboardData({ tasks, today }),
    [tasks, today]
  );
  const dhoniData = useMemo(
    () => computeCaptainsStrategyData({ tasks, meetings, commitments, today }),
    [tasks, meetings, commitments, today]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="The Legends' Lounge Daily Entrance"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 sm:p-6 legends-entrance-backdrop legends-arena-bg backdrop-blur-md"
    >
      <div className="relative my-auto w-full max-w-5xl rounded-3xl border border-white/15 bg-black/55 p-6 shadow-2xl sm:p-8">
        {/* Top Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/12 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            The Legends&apos; Lounge · Daily Entrance
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/10"
            >
              <FastForward className="h-3.5 w-3.5" />
              Skip Entrance
            </button>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Close daily entrance"
              className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Welcome Message */}
        <div className="mt-5 text-center sm:text-left">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Welcome back, {userIdentity} — {getGreeting()}.
          </h1>
          <p className="mt-1.5 text-sm text-zinc-300/85">
            Step into your corner for {today}. Select a room below to open your live command centre, or skip straight to the workspace.
          </p>
        </div>

        {/* Three Character Cards with Staggered Entrance */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <LegendCharacterCard
            legendId="tribal_chief"
            compact
            isPreferredCorner={legendsCorner === "tribal_chief"}
            stats={[
              {
                label: "Overdue",
                value:
                  romanData.overdueTasks.length +
                  romanData.overdueCommitments.length,
                highlight:
                  romanData.overdueTasks.length +
                    romanData.overdueCommitments.length >
                  0,
              },
              {
                label: "Commitments",
                value: romanData.pendingCommitments.length,
              },
            ]}
            onSelect={onSelectLegend}
            className="legends-card-rise legends-card-rise-1"
          />

          <LegendCharacterCard
            legendId="chase_master"
            compact
            isPreferredCorner={legendsCorner === "chase_master"}
            stats={[
              {
                label: "Daily Goal",
                value: `${viratData.dailyGoalPercent}%`,
                highlight: true,
              },
              {
                label: "Streak",
                value: `${viratData.currentStreakDays}d`,
              },
            ]}
            onSelect={onSelectLegend}
            className="legends-card-rise legends-card-rise-2"
          />

          <LegendCharacterCard
            legendId="captain"
            compact
            isPreferredCorner={legendsCorner === "captain"}
            stats={[
              {
                label: "Blockers",
                value: dhoniData.blockers.length,
                highlight: dhoniData.blockers.length > 0,
              },
              {
                label: "Decisions",
                value: dhoniData.pendingDecisions.length,
              },
            ]}
            onSelect={onSelectLegend}
            className="legends-card-rise legends-card-rise-3"
          />
        </div>

        {/* Today's Priorities Strip */}
        <div className="mt-6 rounded-2xl border border-white/10 bg-black/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              Today&apos;s Top Priorities
            </span>
            <span className="text-[11px] text-zinc-400 tabular-nums">
              {tasks.filter((t) => t.status !== "completed").length} open tasks
            </span>
          </div>

          {topPriorities.length === 0 ? (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Your Match Card is clear today — zero pending priorities.
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {topPriorities.map((task) => {
                const overdue = isTaskOverdue(task, today);
                return (
                  <div
                    key={task.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase text-amber-300">
                        {task.priority}
                      </span>
                      {overdue && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-400">
                          <AlertTriangle className="h-3 w-3" /> Overdue
                        </span>
                      )}
                    </div>
                    <div className="mt-1 truncate text-xs font-semibold text-white">
                      {task.title}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={dailyEntranceEnabled}
              onChange={(e) => onToggleAutoShow(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-400"
            />
            Show optional Daily Entrance once per day
          </label>

          <p className="text-[10px] text-zinc-500 max-w-md text-right">
            {LEGENDS_DISCLAIMER}
          </p>
        </div>
      </div>
    </div>
  );
}
