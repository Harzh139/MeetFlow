"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Play, Sparkles } from "lucide-react";
import type {
  CommitmentRecord,
  CommitmentStatus,
  LegendId,
  LegendsAdviceResponse,
  LegendsCorner,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";
import {
  computeCaptainsStrategyData,
  computeChaseScoreboardData,
  computeTribalChiefCommandData,
  LEGENDS_CORNER_OPTIONS,
  LEGENDS_DISCLAIMER,
} from "@/lib/legends";
import { LegendCharacterCard } from "@/components/legends/LegendCharacterCard";
import { TribalChiefCommandCentre } from "@/components/legends/TribalChiefCommandCentre";
import { ChaseScoreboardRoom } from "@/components/legends/ChaseScoreboardRoom";
import { CaptainsStrategyRoom } from "@/components/legends/CaptainsStrategyRoom";
import { LegendsAdvicePanel } from "@/components/legends/LegendsAdvicePanel";

interface LegendsLoungeViewProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  userIdentity: string;
  legendsCorner: LegendsCorner;
  initialActiveLegend?: LegendId | null;
  onConsumeInitialLegend?: () => void;
  onCornerChange: (corner: LegendsCorner) => Promise<void>;
  onReplayEntrance: () => void;
  onToggleTask: (task: TaskRecord) => Promise<void>;
  onUpdateCommitment: (
    id: string,
    patch: { status?: CommitmentStatus }
  ) => Promise<void>;
  onOpenMeeting: (meetingId: string) => void;
  onNavigate: (
    tab: "tasks" | "meetings" | "commitments" | "insights" | "settings"
  ) => void;
}

function defaultLegendForCorner(corner: LegendsCorner): LegendId {
  if (corner === "tribal_chief" || corner === "chase_master" || corner === "captain") {
    return corner;
  }
  return "tribal_chief";
}

export function LegendsLoungeView({
  tasks,
  meetings,
  commitments,
  today,
  legendsCorner,
  initialActiveLegend,
  onConsumeInitialLegend,
  onCornerChange,
  onReplayEntrance,
  onToggleTask,
  onUpdateCommitment,
  onOpenMeeting,
  onNavigate,
}: LegendsLoungeViewProps) {
  const [activeLegend, setActiveLegend] = useState<LegendId>(
    initialActiveLegend ?? defaultLegendForCorner(legendsCorner)
  );
  const [advice, setAdvice] = useState<LegendsAdviceResponse | null>(null);
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [adviceError, setAdviceError] = useState<string | null>(null);
  const [showAdvicePanel, setShowAdvicePanel] = useState(false);

  useEffect(() => {
    if (initialActiveLegend) {
      setActiveLegend(initialActiveLegend);
      onConsumeInitialLegend?.();
    }
  }, [initialActiveLegend, onConsumeInitialLegend]);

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

  async function handleFetchLegendsAdvice() {
    setShowAdvicePanel(true);
    setAdviceLoading(true);
    setAdviceError(null);
    try {
      const res = await fetch("/api/legends/advice", {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate Legends' Advice");
      }
      setAdvice(data as LegendsAdviceResponse);
    } catch (err) {
      setAdviceError(
        err instanceof Error
          ? err.message
          : "Unable to analyze workspace data right now."
      );
    } finally {
      setAdviceLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* HERO HEADER */}
      <section className="mf-card relative overflow-hidden p-6 sm:p-7">
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              "radial-gradient(60% 80% at 15% 0%, rgba(220,38,38,0.14) 0%, transparent 60%), radial-gradient(60% 80% at 85% 0%, rgba(34,197,94,0.12) 0%, transparent 60%), radial-gradient(50% 80% at 50% 0%, rgba(212,175,55,0.12) 0%, transparent 65%)",
          }}
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[var(--mf-accent-text)]">
              MeetFlow · Executive Sports-Entertainment Experience
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[var(--mf-text)] sm:text-3xl">
              THE LEGENDS&apos; LOUNGE
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mf-text-secondary)]">
              Three leadership rooms powered by your live MeetFlow data — take command of responsibilities, chase daily consistency, or strategize calmly like a captain.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onReplayEntrance}
              className="mf-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold"
            >
              <Play className="h-3.5 w-3.5" />
              Daily Entrance
            </button>
            <button
              type="button"
              onClick={() => void handleFetchLegendsAdvice()}
              disabled={adviceLoading}
              className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold"
            >
              <Sparkles className="h-4 w-4" />
              What Would the Legends Do?
            </button>
          </div>
        </div>

        {/* Quick Choose Your Corner Bar */}
        <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--mf-border)] pt-4">
          <div className="text-xs font-semibold text-[var(--mf-text-secondary)]">
            Choose Your Corner{" "}
            <span className="font-normal text-[var(--mf-text-muted)]">
              (sets AI tone &amp; dashboard emphasis)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {LEGENDS_CORNER_OPTIONS.map((opt) => {
              const selected = legendsCorner === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    void onCornerChange(opt.id);
                    if (opt.id !== "all_three") {
                      setActiveLegend(opt.id);
                    }
                  }}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? "border-[var(--mf-accent)] bg-[var(--mf-accent-soft)] text-[var(--mf-text)]"
                      : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text-secondary)] hover:border-[var(--mf-border-strong)] hover:text-[var(--mf-text)]"
                  }`}
                >
                  <span className="flex items-center -space-x-1">
                    {opt.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-full border border-black/40"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* THREE CINEMATIC INTERACTIVE CHARACTER CARDS */}
      <section aria-label="Legend character cards">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <LegendCharacterCard
            legendId="tribal_chief"
            active={activeLegend === "tribal_chief"}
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
              {
                label: "Priorities",
                value: romanData.importantPriorities.length,
              },
            ]}
            ctaLabel="Open Command Centre"
            onSelect={(id) => setActiveLegend(id)}
          />

          <LegendCharacterCard
            legendId="chase_master"
            active={activeLegend === "chase_master"}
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
              {
                label: "This Week",
                value: viratData.completedThisWeek,
              },
            ]}
            ctaLabel="Open Chase Scoreboard"
            onSelect={(id) => setActiveLegend(id)}
          />

          <LegendCharacterCard
            legendId="captain"
            active={activeLegend === "captain"}
            isPreferredCorner={legendsCorner === "captain"}
            stats={[
              {
                label: "Decisions",
                value: dhoniData.pendingDecisions.length,
              },
              {
                label: "Blockers",
                value: dhoniData.blockers.length,
                highlight: dhoniData.blockers.length > 0,
              },
              {
                label: "Meetings",
                value: dhoniData.upcomingMeetings.length,
              },
            ]}
            ctaLabel="Open Strategy Room"
            onSelect={(id) => setActiveLegend(id)}
          />
        </div>
      </section>

      {/* "WHAT WOULD THE LEGENDS DO?" PANEL */}
      {showAdvicePanel && (
        <LegendsAdvicePanel
          advice={advice}
          loading={adviceLoading}
          error={adviceError}
          onRefresh={handleFetchLegendsAdvice}
          onSelectLegend={(id) => setActiveLegend(id)}
        />
      )}

      {/* ACTIVE INTERACTIVE ROOM */}
      <section aria-label="Active Legend room">
        {activeLegend === "tribal_chief" && (
          <TribalChiefCommandCentre
            tasks={tasks}
            meetings={meetings}
            commitments={commitments}
            today={today}
            onToggleTask={onToggleTask}
            onUpdateCommitment={onUpdateCommitment}
            onOpenMeeting={onOpenMeeting}
            onNavigateTasks={() => onNavigate("tasks")}
            onNavigateCommitments={() => onNavigate("commitments")}
          />
        )}

        {activeLegend === "chase_master" && (
          <ChaseScoreboardRoom
            tasks={tasks}
            today={today}
            onToggleTask={onToggleTask}
            onNavigateTasks={() => onNavigate("tasks")}
            onNavigateInsights={() => onNavigate("insights")}
          />
        )}

        {activeLegend === "captain" && (
          <CaptainsStrategyRoom
            tasks={tasks}
            meetings={meetings}
            commitments={commitments}
            today={today}
            onOpenMeeting={onOpenMeeting}
            onNavigateMeetings={() => onNavigate("meetings")}
            onAskLegendsAdvice={() => void handleFetchLegendsAdvice()}
          />
        )}
      </section>

      {/* Subtle Creative Inspiration Disclaimer */}
      <p className="text-center text-[11px] text-[var(--mf-text-muted)]">
        {LEGENDS_DISCLAIMER}
      </p>
    </div>
  );
}
