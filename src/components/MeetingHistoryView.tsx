"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCopy,
  FileText,
  HelpCircle,
  Lock,
  Sparkles,
  Trash2,
  Users,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { MeetingRecord, TaskRecord } from "@/types/meetflow";

interface MeetingHistoryViewProps {
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
  selectedMeetingId: string | null;
  onSelectMeeting: (id: string) => void;
  onDeleteMeeting: (id: string) => Promise<void>;
  onToggleTaskStatus: (task: TaskRecord) => Promise<void>;
  onOpenAnalyze: () => void;
}

export function MeetingHistoryView({
  meetings,
  tasks,
  selectedMeetingId,
  onSelectMeeting,
  onDeleteMeeting,
  onToggleTaskStatus,
  onOpenAnalyze,
}: MeetingHistoryViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  const activeMeeting = useMemo(() => {
    if (meetings.length === 0) return null;
    if (selectedMeetingId) {
      return meetings.find((m) => m.id === selectedMeetingId) ?? meetings[0];
    }
    return meetings[0];
  }, [meetings, selectedMeetingId]);

  const linkedTasks = useMemo(() => {
    if (!activeMeeting) return [];
    return tasks.filter((t) => t.sourceMeetingId === activeMeeting.id);
  }, [activeMeeting, tasks]);

  async function copyFollowUp(meeting: MeetingRecord) {
    await navigator.clipboard.writeText(meeting.analysis.followUpReport);
    setCopiedId(meeting.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  if (meetings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <FileText className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No meeting history yet
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Analyze your first meeting transcript to build a searchable archive of
          summaries, decisions, blockers, and follow-up reports.
        </p>
        <button
          type="button"
          onClick={onOpenAnalyze}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Analyze Transcript
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Meeting History
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {meetings.length} analyzed meeting{meetings.length === 1 ? "" : "s"}{" "}
          with preserved AI reports and linked action items.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List */}
        <div className="space-y-2.5 lg:col-span-4">
          {meetings.map((meeting) => {
            const meetingTasks = tasks.filter(
              (t) => t.sourceMeetingId === meeting.id
            );
            const completedCount = meetingTasks.filter(
              (t) => t.status === "completed"
            ).length;
            const isSelected = activeMeeting?.id === meeting.id;

            return (
              <button
                key={meeting.id}
                type="button"
                onClick={() => {
                  onSelectMeeting(meeting.id);
                  setShowTranscript(false);
                }}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? "border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-100"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {meeting.title}
                  </h3>
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {meeting.meetingDate}
                  </span>
                </div>

                <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                  {meeting.analysis.executiveSummary}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {meeting.participants.length || "—"}
                  </span>
                  <span>·</span>
                  <span>
                    {completedCount}/{meetingTasks.length} tasks done
                  </span>
                  <span>·</span>
                  <span>{meeting.analysis.decisions.length} decisions</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Detail Panel */}
        {activeMeeting && (
          <div className="space-y-5 lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {activeMeeting.title}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        activeMeeting.isMock
                          ? "bg-amber-100 text-amber-800"
                          : "bg-indigo-100 text-indigo-800"
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      Processed by {activeMeeting.modelUsed}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {activeMeeting.meetingDate}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {activeMeeting.participants.length > 0
                        ? activeMeeting.participants.join(", ")
                        : "Participants inferred from transcript"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyFollowUp(activeMeeting)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === activeMeeting.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="h-3.5 w-3.5" />
                        Copy Follow-Up
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMeeting(activeMeeting.id)}
                    className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete meeting record"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Executive Summary */}
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Executive Summary
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                  {activeMeeting.analysis.executiveSummary}
                </p>
              </div>

              {/* Decisions / Blockers / Questions */}
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Decisions ({activeMeeting.analysis.decisions.length})
                  </div>
                  <ul className="mt-2 space-y-2 text-xs text-slate-700">
                    {activeMeeting.analysis.decisions.length === 0 ? (
                      <li className="text-slate-500">None recorded</li>
                    ) : (
                      activeMeeting.analysis.decisions.map((d, i) => (
                        <li key={i} className="rounded-lg bg-white p-2">
                          <div className="font-medium text-slate-900">
                            {d.decision}
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                    Blockers ({activeMeeting.analysis.blockers.length})
                  </div>
                  <ul className="mt-2 space-y-2 text-xs text-slate-700">
                    {activeMeeting.analysis.blockers.length === 0 ? (
                      <li className="text-slate-500">None recorded</li>
                    ) : (
                      activeMeeting.analysis.blockers.map((b, i) => (
                        <li key={i} className="rounded-lg bg-white p-2">
                          <div className="font-medium text-slate-900">
                            {b.title}
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
                    Open Questions (
                    {activeMeeting.analysis.unresolvedQuestions.length})
                  </div>
                  <ul className="mt-2 space-y-2 text-xs text-slate-700">
                    {activeMeeting.analysis.unresolvedQuestions.length === 0 ? (
                      <li className="text-slate-500">None recorded</li>
                    ) : (
                      activeMeeting.analysis.unresolvedQuestions.map((q, i) => (
                        <li key={i} className="rounded-lg bg-white p-2">
                          {q.question}
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>

              {/* Discussion Points */}
              {activeMeeting.analysis.discussionPoints.length > 0 && (
                <div className="mt-5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Detailed Discussion Points
                  </h3>
                  <div className="mt-2 space-y-2.5">
                    {activeMeeting.analysis.discussionPoints.map((dp, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                      >
                        <div className="text-xs font-semibold text-slate-900">
                          {dp.topic}
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {dp.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Linked Tasks */}
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Saved Action Items ({linkedTasks.length})
                </h3>
                {linkedTasks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No active tasks linked to this meeting.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {linkedTasks.map((task) => {
                      const done = task.status === "completed";
                      return (
                        <div
                          key={task.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => onToggleTaskStatus(task)}
                              className="mt-0.5 text-slate-400 hover:text-indigo-600"
                            >
                              {done ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <Circle className="h-4 w-4" />
                              )}
                            </button>
                            <div>
                              <div
                                className={`text-xs font-semibold ${
                                  done
                                    ? "text-slate-400 line-through"
                                    : "text-slate-900"
                                }`}
                              >
                                {task.title}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span>
                                  {task.assignedPerson ?? "Unassigned"}
                                </span>
                                {task.explicitDeadline && (
                                  <span className="inline-flex items-center gap-1 text-indigo-700">
                                    <Lock className="h-2.5 w-2.5" />
                                    Due {task.explicitDeadline}
                                  </span>
                                )}
                                {task.carryForwardCount > 0 && (
                                  <span className="font-medium text-amber-700">
                                    Carried {task.carryForwardCount}×
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            {task.priority}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Follow-Up Report */}
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Concise Meeting Follow-Up Report
                </h3>
                <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700">
                  {activeMeeting.analysis.followUpReport}
                </pre>
              </div>

              {/* Collapsible Raw Transcript */}
              <div className="mt-5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowTranscript((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  {showTranscript ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                  {showTranscript ? "Hide Raw Transcript" : "View Raw Transcript"}
                </button>
                {showTranscript && (
                  <pre className="mt-2.5 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700">
                    {activeMeeting.transcript}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
