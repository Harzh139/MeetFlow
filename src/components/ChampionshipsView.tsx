"use client";

import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Lock, Sparkles, Trophy } from "lucide-react";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";
import {
  computeGamificationProfile,
  type AchievementBadge,
} from "@/lib/gamification";
import {
  ChampionshipEmblem,
  TribalPatternOverlay,
} from "@/components/arena/ArenaGraphics";

interface ChampionshipsViewProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
}

const PILLAR_STYLE: Record<AchievementBadge["pillar"], string> = {
  "Tribal Chief": "border-red-500/35 bg-red-950/35 text-amber-300",
  "The Chase": "border-emerald-500/35 bg-emerald-950/30 text-emerald-300",
  "The Captain": "border-yellow-600/35 bg-yellow-950/25 text-yellow-200",
  "The Main Event": "border-amber-400/35 bg-amber-950/30 text-amber-200",
};

export function ChampionshipsView({
  tasks,
  meetings,
  commitments,
  today,
}: ChampionshipsViewProps) {
  const [pillarFilter, setPillarFilter] = useState<
    "all" | AchievementBadge["pillar"]
  >("all");

  const profile = useMemo(
    () => computeGamificationProfile({ tasks, meetings, commitments, today }),
    [tasks, meetings, commitments, today]
  );

  const unlockedCount = profile.achievements.filter((a) => a.unlocked).length;

  const filtered = useMemo(() => {
    if (pillarFilter === "all") return profile.achievements;
    return profile.achievements.filter((a) => a.pillar === pillarFilter);
  }, [profile.achievements, pillarFilter]);

  return (
    <div className="space-y-6">
      {/* Championship Showcase Hero */}
      <section className="arena-head-of-table p-6 sm:p-7">
        <TribalPatternOverlay className="absolute right-0 bottom-0 h-32 w-80 text-amber-400 opacity-45" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              Championship Collection · Real Activity Milestones
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--mf-text)] sm:text-3xl">
              Level {profile.level} — {profile.levelTitle}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-[var(--mf-text-secondary)]">
              Every championship is earned strictly through recorded tasks, fulfilled Player Contracts, Team Huddles, and sustainable consistency.
            </p>
          </div>

          <div className="w-full max-w-xs rounded-2xl border border-amber-400/30 bg-black/35 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-200">
                {unlockedCount} / {profile.achievements.length} Titles Held
              </span>
              <span className="font-mono font-bold text-amber-300 tabular-nums">
                {profile.totalXp} XP
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--mf-bg-subtle)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${profile.progressPercent}%`,
                  background: "var(--mf-accent-gradient)",
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--mf-text-muted)]">
              <span>
                {profile.xpInCurrentLevel}/{profile.xpForNextLevel} XP to Level{" "}
                {profile.level + 1}
              </span>
              <span>{profile.weeklyActiveDays}d active this week</span>
            </div>
          </div>
        </div>
      </section>

      {/* Pillar Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            "all",
            "Tribal Chief",
            "The Chase",
            "The Captain",
            "The Main Event",
          ] as const
        ).map((pillar) => (
          <button
            key={pillar}
            type="button"
            onClick={() => setPillarFilter(pillar)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              pillarFilter === pillar
                ? "border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                : "border border-[var(--mf-border)] bg-[var(--mf-surface)] text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            }`}
          >
            {pillar === "all" ? "All Championships" : pillar}
          </button>
        ))}
      </div>

      {/* Championship Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((ach) => (
          <div
            key={ach.id}
            className={`arena-reveal relative flex flex-col justify-between rounded-2xl border p-5 transition ${
              ach.unlocked
                ? "arena-main-event-card border-amber-400/40"
                : "mf-card opacity-85"
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border ${
                    ach.unlocked
                      ? "border-amber-400/45 bg-amber-500/15 text-amber-300 shadow-[0_0_24px_rgba(212,175,55,0.2)]"
                      : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text-muted)]"
                  }`}
                >
                  <ChampionshipEmblem
                    variant={ach.emblem}
                    unlocked={ach.unlocked}
                    className="h-11 w-11"
                  />
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${PILLAR_STYLE[ach.pillar]}`}
                  >
                    {ach.pillar}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-amber-300">
                    +{ach.xpBonus} XP
                  </span>
                </div>
              </div>

              <h3 className="mt-4 flex items-center gap-2 text-base font-bold text-[var(--mf-text)]">
                {ach.title}
                {ach.unlocked ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[var(--mf-text-muted)]" />
                )}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                {ach.description}
              </p>
            </div>

            <div className="mt-4 border-t border-[var(--mf-border)] pt-3.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--mf-text-muted)]">
                  Criteria: {ach.unlockCriteria}
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    ach.unlocked
                      ? "text-emerald-400"
                      : "text-[var(--mf-text-secondary)]"
                  }`}
                >
                  {ach.progressLabel}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--mf-bg-subtle)]">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    ach.unlocked ? "bg-emerald-400" : "bg-[var(--mf-accent)]"
                  }`}
                  style={{ width: `${ach.progressPercent}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--mf-text-muted)]">
                {ach.unlocked ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Award className="h-3 w-3" />
                    Earned {ach.earnedDate ?? "in Arena"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    In progress ({ach.progressPercent}%)
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
