"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  FileText,
  Gavel,
  Handshake,
  ListChecks,
  MessageSquareText,
  Search,
  Sparkles,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import type {
  MeetingRecord,
  SystemStatus,
  TaskRecord,
} from "@/types/meetflow";
import { AnalyzeMeetingView } from "@/components/AnalyzeMeetingView";
import { MeetingMemoryView } from "@/components/MeetingMemoryView";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

type MeetingsSubTab = "history" | "analyze" | "memory";

interface MeetingsHubViewProps {
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
  systemStatus: SystemStatus;
  userIdentity: string;
  selectedMeetingId: string | null;
  initialSubTab?: MeetingsSubTab;
  onConsumeInitialSubTab?: () => void;
  onSelectMeeting: (id: string | null) => void;
  onDeleteMeeting: (id: string) => Promise<void>;
  onToggleTaskStatus: (task: TaskRecord) => Promise<void>;
  onUserIdentityChange: (name: string) => void;
  onSaved: (result: {
    meetingId: string;
    savedCount: number;
    skippedDuplicatesCount: number;
  }) => Promise<void>;
}

export function MeetingsHubView({
  meetings,
  tasks,
  systemStatus,
  userIdentity,
  selectedMeetingId,
  initialSubTab,
  onConsumeInitialSubTab,
  onSelectMeeting,
  onDeleteMeeting,
  onToggleTaskStatus,
  onUserIdentityChange,
  onSaved,
}: MeetingsHubViewProps) {
  const [subTab, setSubTab] = useState<MeetingsSubTab>(
    initialSubTab ?? "history"
  );
  const [search, setSearch] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [deletingMeeting, setDeletingMeeting] = useState<MeetingRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onConsumeInitialSubTab?.();
    }
  }, [initialSubTab, onConsumeInitialSubTab]);

  const sortedMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...meetings]
      .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate))
      .filter((m) => {
        if (!q) return true;
        const hay = `${m.title} ${m.analysis.executiveSummary} ${m.participants.join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
  }, [meetings, search]);

  const activeMeeting = useMemo(() => {
    if (selectedMeetingId) {
      const found = meetings.find((m) => m.id === selectedMeetingId);
      if (found) return found;
    }
    return sortedMeetings[0] ?? null;
  }, [meetings, selectedMeetingId, sortedMeetings]);

  const activeIndex = activeMeeting
    ? sortedMeetings.findIndex((m) => m.id === activeMeeting.id)
    : -1;

  const activeMeetingTasks = useMemo(() => {
    if (!activeMeeting) return [];
    return tasks.filter((t) => t.sourceMeetingId === activeMeeting.id);
  }, [tasks, activeMeeting]);

  async function confirmDelete() {
    if (!deletingMeeting) return;
    setDeleting(true);
    try {
      await onDeleteMeeting(deletingMeeting.id);
      setDeletingMeeting(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--mf-text)]">
            Meetings
          </h1>
          <p className="mt-1 text-sm text-[var(--mf-text-secondary)]">
            Review structured meeting summaries, decisions, blockers, commitments, and transcripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--mf-border)] bg-[var(--mf-surface)] p-1">
            <button
              type="button"
              onClick={() => setSubTab("history")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === "history"
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              History ({meetings.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("analyze")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === "analyze"
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Analyze Transcript
            </button>
            <button
              type="button"
              onClick={() => setSubTab("memory")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === "memory"
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              Ask Memory
            </button>
          </div>
        </div>
      </div>

      {/* Analyze Sub-View */}
      {subTab === "analyze" && (
        <div className="rounded-2xl border border-[var(--mf-border)] bg-white p-5 text-slate-900">
          <AnalyzeMeetingView
            existingTasks={tasks}
            systemStatus={systemStatus}
            userIdentity={userIdentity}
            onUserIdentityChange={onUserIdentityChange}
            onSaved={async (result) => {
              await onSaved(result);
              setSubTab("history");
            }}
          />
        </div>
      )}

      {/* Memory Sub-View */}
      {subTab === "memory" && (
        <div className="rounded-2xl border border-[var(--mf-border)] bg-white p-5 text-slate-900">
          <MeetingMemoryView
            meetingsCount={meetings.length}
            onOpenMeeting={(id) => {
              onSelectMeeting(id);
              setSubTab("history");
            }}
          />
        </div>
      )}

      {/* History & 7-Section Detail View */}
      {subTab === "history" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left Rail: Searchable Meeting List */}
          <div className="space-y-3 xl:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--mf-text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search meetings, topics, participants..."
                className="mf-input w-full py-2 pl-9 pr-3 text-sm"
              />
            </div>

            {sortedMeetings.length === 0 ? (
              <div className="mf-card p-8 text-center">
                <Video className="mx-auto h-8 w-8 text-[var(--mf-text-muted)]" />
                <p className="mt-2.5 text-sm font-medium text-[var(--mf-text)]">
                  No meetings found
                </p>
                <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
                  Analyze a transcript or sync from Wispr Flow MCP.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab("analyze")}
                  className="mf-btn-primary mt-4 px-4 py-2 text-xs font-semibold"
                >
                  Analyze First Meeting
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[72vh] overflow-y-auto pr-1">
                {sortedMeetings.map((m) => {
                  const selected = activeMeeting?.id === m.id;
                  const count = tasks.filter(
                    (t) => t.sourceMeetingId === m.id
                  ).length;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectMeeting(m.id);
                        setShowTranscript(false);
                      }}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)]"
                          : "border-[var(--mf-border)] bg-[var(--mf-surface)] hover:border-[var(--mf-border-strong)] hover:bg-[var(--mf-surface-elevated)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[var(--mf-text)] line-clamp-1">
                          {m.title}
                        </h3>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--mf-text-muted)]">
                          {m.meetingDate}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-[var(--mf-text-secondary)]">
                        {m.analysis.executiveSummary}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--mf-text-muted)]">
                        <span className="rounded-full bg-[var(--mf-bg-subtle)] px-2 py-0.5 font-medium text-[var(--mf-text-secondary)]">
                          {count} task{count === 1 ? "" : "s"}
                        </span>
                        <span className="rounded-full bg-[var(--mf-bg-subtle)] px-2 py-0.5">
                          {m.analysis.decisions.length} decision
                          {m.analysis.decisions.length === 1 ? "" : "s"}
                        </span>
                        {m.sourceProvider === "wispr_flow" && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                            Wispr Flow
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: 7-Section Meeting Detail */}
          <div className="xl:col-span-8">
            {!activeMeeting ? (
              <div className="mf-card p-12 text-center">
                <p className="text-sm text-[var(--mf-text-muted)]">
                  Select a meeting from the left to inspect its full intelligence breakdown.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Meeting Detail Header */}
                <div className="mf-card p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mf-text-muted)]">
                        <span className="font-mono">{activeMeeting.meetingDate}</span>
                        <span>·</span>
                        <span>
                          {activeMeeting.sourceProvider === "wispr_flow"
                            ? "Wispr Flow MCP"
                            : "Manual Transcript"}
                        </span>
                        <span>·</span>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {activeMeeting.processingStatus ?? "processed"}
                        </span>
                      </div>
                      <h2 className="mt-1.5 text-xl font-semibold text-[var(--mf-text)]">
                        {activeMeeting.title}
                      </h2>
                      {activeMeeting.participants.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--mf-text-secondary)]">
                          <Users className="h-3.5 w-3.5 text-[var(--mf-text-muted)]" />
                          {activeMeeting.participants.map((p) => (
                            <span
                              key={p}
                              className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-0.5 text-[11px]"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={activeIndex <= 0}
                        onClick={() =>
                          activeIndex > 0 &&
                          onSelectMeeting(sortedMeetings[activeIndex - 1].id)
                        }
                        className="mf-btn-secondary p-1.5 disabled:opacity-40"
                        aria-label="Previous meeting"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          activeIndex === -1 ||
                          activeIndex >= sortedMeetings.length - 1
                        }
                        onClick={() =>
                          activeIndex < sortedMeetings.length - 1 &&
                          onSelectMeeting(sortedMeetings[activeIndex + 1].id)
                        }
                        className="mf-btn-secondary p-1.5 disabled:opacity-40"
                        aria-label="Next meeting"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingMeeting(activeMeeting)}
                        className="rounded-lg border border-[var(--mf-border)] p-1.5 text-[var(--mf-text-muted)] transition hover:border-rose-500/35 hover:bg-rose-500/15 hover:text-rose-400"
                        aria-label="Delete meeting"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* 1. Executive Summary */}
                  <div className="mt-5 rounded-xl border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)]/50 p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
                      1. Executive Summary
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--mf-text)]">
                      {activeMeeting.analysis.executiveSummary}
                    </p>
                  </div>
                </div>

                {/* 2. Key Discussion Points */}
                <section className="mf-card p-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                    <MessageSquareText className="h-4 w-4 text-[var(--mf-accent-text)]" />
                    2. Key Discussion Points ({activeMeeting.analysis.discussionPoints.length})
                  </h3>
                  {activeMeeting.analysis.discussionPoints.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                      No structured discussion points recorded.
                    </p>
                  ) : (
                    <div className="mt-3.5 space-y-3">
                      {activeMeeting.analysis.discussionPoints.map((dp, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4"
                        >
                          <div className="text-sm font-semibold text-[var(--mf-text)]">
                            {dp.topic}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                            {dp.summary}
                          </p>
                          {dp.keyTakeaways.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs text-[var(--mf-text-secondary)]">
                              {dp.keyTakeaways.map((kt, j) => (
                                <li key={j}>• {kt}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 3. Decisions Made */}
                <section className="mf-card p-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                    <Gavel className="h-4 w-4 text-emerald-400" />
                    3. Decisions Made ({activeMeeting.analysis.decisions.length})
                  </h3>
                  {activeMeeting.analysis.decisions.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                      No explicit decisions recorded in this meeting.
                    </p>
                  ) : (
                    <div className="mt-3.5 space-y-2.5">
                      {activeMeeting.analysis.decisions.map((d, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[var(--mf-text)]">
                              {d.decision}
                            </span>
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                              {d.status ?? "finalized"}
                            </span>
                          </div>
                          {d.rationale && (
                            <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
                              {d.rationale}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 4. Action Items */}
                <section className="mf-card p-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                    <ListChecks className="h-4 w-4 text-sky-400" />
                    4. Action Items ({activeMeetingTasks.length})
                  </h3>
                  {activeMeetingTasks.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                      No tracked tasks linked to this meeting.
                    </p>
                  ) : (
                    <div className="mt-3.5 space-y-2">
                      {activeMeetingTasks.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => void onToggleTaskStatus(t)}
                              className="text-[var(--mf-text-muted)] hover:text-emerald-400"
                            >
                              {t.status === "completed" ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <Circle className="h-4 w-4" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <p
                                className={`truncate text-sm font-medium ${
                                  t.status === "completed"
                                    ? "line-through text-[var(--mf-text-muted)]"
                                    : "text-[var(--mf-text)]"
                                }`}
                              >
                                {t.title}
                              </p>
                              <p className="text-[11px] text-[var(--mf-text-muted)]">
                                {t.assignedPerson ?? "Unassigned"}
                                {t.explicitDeadline
                                  ? ` · Due ${t.explicitDeadline}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <span className="rounded-full bg-[var(--mf-surface-elevated)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--mf-text-secondary)]">
                            {t.priority}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 5. Blockers & 6. Commitments */}
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <section className="mf-card p-5">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                      5. Blockers ({activeMeeting.analysis.blockers.length})
                    </h3>
                    {activeMeeting.analysis.blockers.length === 0 ? (
                      <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                        No blockers identified.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {activeMeeting.analysis.blockers.map((b, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3"
                          >
                            <div className="text-xs font-semibold text-rose-200">
                              {b.title}
                            </div>
                            <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
                              {b.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="mf-card p-5">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                      <Handshake className="h-4 w-4 text-amber-400" />
                      6. Commitments ({(activeMeeting.analysis.commitments ?? []).length})
                    </h3>
                    {(activeMeeting.analysis.commitments ?? []).length === 0 ? (
                      <p className="mt-3 text-xs text-[var(--mf-text-muted)]">
                        No explicit commitments extracted.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {(activeMeeting.analysis.commitments ?? []).map(
                          (c, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-3"
                            >
                              <div className="text-xs font-semibold text-[var(--mf-text)]">
                                {c.commitment}
                              </div>
                              <div className="mt-1 text-[11px] text-[var(--mf-text-muted)]">
                                Owner: {c.owner}
                                {c.expectedDeadline
                                  ? ` · Expected ${c.expectedDeadline}`
                                  : ""}
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </section>
                </div>

                {/* 7. Full Transcript */}
                <section className="mf-card p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--mf-text)]">
                      <FileText className="h-4 w-4 text-[var(--mf-text-secondary)]" />
                      7. Full Transcript
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowTranscript((v) => !v)}
                      className="mf-btn-secondary px-3 py-1 text-xs font-medium"
                    >
                      {showTranscript ? "Hide Transcript" : "Show Transcript"}
                    </button>
                  </div>
                  {showTranscript && (
                    <pre className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4 font-mono text-xs leading-relaxed text-[var(--mf-text-secondary)]">
                      {activeMeeting.transcript || "No transcript text available."}
                    </pre>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingMeeting)}
        title="Delete meeting?"
        description={
          deletingMeeting
            ? `Delete "${deletingMeeting.title}" from meeting history? Existing tasks will remain preserved.`
            : ""
        }
        confirmLabel="Delete Meeting"
        danger
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingMeeting(null)}
      />
    </div>
  );
}
