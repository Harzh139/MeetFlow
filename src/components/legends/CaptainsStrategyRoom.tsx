"use client";

import React from "react";
import {
  ArrowRight,
  Compass,
  HelpCircle,
  Scale,
  ShieldAlert,
  Sparkles,
  Video,
} from "lucide-react";
import type {
  CommitmentRecord,
  MeetingRecord,
  TaskRecord,
} from "@/types/meetflow";
import { computeCaptainsStrategyData } from "@/lib/legends";

interface CaptainsStrategyRoomProps {
  tasks: TaskRecord[];
  meetings: MeetingRecord[];
  commitments: CommitmentRecord[];
  today: string;
  onOpenMeeting: (meetingId: string) => void;
  onNavigateMeetings: () => void;
  onAskLegendsAdvice: () => void;
}

export function CaptainsStrategyRoom({
  tasks,
  meetings,
  commitments,
  today,
  onOpenMeeting,
  onNavigateMeetings,
  onAskLegendsAdvice,
}: CaptainsStrategyRoomProps) {
  const data = computeCaptainsStrategyData({
    tasks,
    meetings,
    commitments,
    today,
  });

  return (
    <div
      className="space-y-6 rounded-2xl border p-5 sm:p-6 arena-reveal"
      style={{
        background: "var(--legend-dhoni-surface)",
        borderColor: "var(--legend-dhoni-border)",
      }}
    >
      {/* Room Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-yellow-600/40 bg-yellow-950/40 text-yellow-200">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#e2c987]">
              THE CAPTAIN · PLAY IT SMART
            </div>
            <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">
              Captain&apos;s Strategy Room
            </h2>
            <p className="mt-1 text-xs text-zinc-300/80">
              Composed tactical briefing of pending decisions, upcoming meetings, active blockers, and data-backed recommendations.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAskLegendsAdvice}
          className="inline-flex items-center gap-2 rounded-xl border border-[#c8a962]/45 bg-[#c8a962]/15 px-3.5 py-2 text-xs font-semibold text-[#e2c987] transition hover:bg-[#c8a962]/25"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Run AI Strategy Advice
        </button>
      </div>

      {/* Tactical Recommendations Banner */}
      <section className="rounded-xl border border-[#c8a962]/30 bg-black/35 p-4">
        <div className="flex items-center gap-2 pb-3 border-b border-white/10">
          <Sparkles className="h-4 w-4 text-[#c8a962]" />
          <h3 className="text-sm font-semibold text-white">
            Strategic Recommendations (Grounded in Real Data)
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.strategicRecommendations.map((rec, i) => (
            <div
              key={i}
              className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#f3e3b4]">
                  {rec.title}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    rec.priority === "high"
                      ? "border border-amber-400/35 bg-amber-500/15 text-amber-200"
                      : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {rec.priority}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                {rec.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3-Column / Responsive Strategy Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* 1. Pending Decisions & Open Questions */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#c8a962]" />
              <h3 className="text-sm font-semibold text-white">
                Pending Decisions
              </h3>
            </div>
            <span className="text-xs font-semibold text-[#e2c987] tabular-nums">
              {data.pendingDecisions.length}
            </span>
          </div>

          {data.pendingDecisions.length === 0 &&
          data.unresolvedQuestions.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No decisions awaiting approval or unresolved questions logged in recent meetings.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {data.pendingDecisions.map((d, idx) => (
                <div
                  key={`dec-${idx}`}
                  className="rounded-lg border border-[#c8a962]/25 bg-[#c8a962]/10 p-3"
                >
                  <div className="text-xs font-semibold text-white">
                    {d.decision}
                  </div>
                  {d.rationale && (
                    <p className="mt-1 line-clamp-2 text-[11px] text-zinc-300/80">
                      {d.rationale}
                    </p>
                  )}
                  <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{d.meetingTitle}</span>
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(d.meetingId)}
                      className="font-semibold text-[#e2c987] hover:underline"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))}

              {data.unresolvedQuestions.slice(0, 3).map((q, idx) => (
                <div
                  key={`q-${idx}`}
                  className="rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex items-start gap-2">
                    <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-100">
                        {q.question}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenMeeting(q.meetingId)}
                        className="mt-1 text-[11px] text-zinc-400 hover:text-[#e2c987]"
                      >
                        From {q.meetingTitle}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Active Blockers */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              <h3 className="text-sm font-semibold text-white">
                Active Blockers
              </h3>
            </div>
            <span className="text-xs font-semibold text-zinc-300 tabular-nums">
              {data.blockers.length}
            </span>
          </div>

          {data.blockers.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              Zero active blockers reported across your analyzed meetings.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.blockers.slice(0, 5).map((b, idx) => (
                <li
                  key={`blk-${idx}`}
                  className="rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-white">
                      {b.title}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        b.impact === "high"
                          ? "border border-red-500/40 bg-red-500/15 text-red-300"
                          : b.impact === "medium"
                            ? "border border-amber-500/40 bg-amber-500/15 text-amber-200"
                            : "border border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      {b.impact}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">
                    {b.description}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{b.owner ? `Owner: ${b.owner}` : b.meetingDate}</span>
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(b.meetingId)}
                      className="font-semibold text-[#e2c987] hover:underline"
                    >
                      View Huddle
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3. Upcoming & Recent Meetings */}
        <section className="rounded-xl border border-white/10 bg-black/35 p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">
                Meetings &amp; Follow-Ups
              </h3>
            </div>
            <button
              type="button"
              onClick={onNavigateMeetings}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#e2c987] hover:underline"
            >
              Team Huddles <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {data.upcomingMeetings.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-400">
              No meetings logged yet. Analyze a transcript or sync Wispr Flow to populate your strategy room.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {data.upcomingMeetings.map((m) => (
                <li key={m.meetingId}>
                  <button
                    type="button"
                    onClick={() => onOpenMeeting(m.meetingId)}
                    className="w-full rounded-lg border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-[#c8a962]/40 hover:bg-white/[0.06]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {m.title}
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-zinc-400 tabular-nums">
                        {m.meetingDate}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span>{m.openTasksCount} open tasks</span>
                      <span>·</span>
                      <span>{m.openFollowUpsCount} follow-ups</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
