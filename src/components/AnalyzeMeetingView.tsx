"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileUp,
  HelpCircle,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import type {
  AnalysisAttempt,
  AnalyzeResponsePayload,
  AssignmentConfidence,
  ReviewDraftTask,
  SystemStatus,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from "@/types/meetflow";
import { findDuplicateTask } from "@/lib/dedup";
import { getSampleTranscripts } from "@/lib/sample-data";

interface AnalyzeMeetingViewProps {
  existingTasks: TaskRecord[];
  systemStatus: SystemStatus;
  userIdentity: string;
  onUserIdentityChange: (name: string) => void;
  onSaved: (result: {
    meetingId: string;
    savedCount: number;
    skippedDuplicatesCount: number;
  }) => Promise<void>;
}

const DRAFT_STORAGE_KEY = "meetflow_unsaved_transcript_draft";

const LOADING_STAGES = [
  "Sending transcript securely to server-side API...",
  "Running Gemini 4 Hydrogen structured JSON extraction (with automatic retry & fallback)...",
  "Validating response against MeetFlow JSON schema...",
  "Checking candidate tasks for duplicates against active tasks...",
];

export function AnalyzeMeetingView({
  existingTasks,
  systemStatus,
  userIdentity,
  onUserIdentityChange,
  onSaved,
}: AnalyzeMeetingViewProps) {
  const samplePresets = useMemo(() => getSampleTranscripts(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingDate, setMeetingDate] = useState(systemStatus.today);
  const [participantsText, setParticipantsText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [forceMock, setForceMock] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [loadingStageIndex, setLoadingStageIndex] = useState(0);
  const [errorState, setErrorState] = useState<{
    message: string;
    retryable: boolean;
    attempts?: AnalysisAttempt[];
  } | null>(null);

  // Restore any preserved unsaved transcript draft on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as {
        meetingTitle?: string;
        meetingDate?: string;
        participantsText?: string;
        transcript?: string;
      };
      if (parsed.transcript && !transcript) {
        if (parsed.meetingTitle) setMeetingTitle(parsed.meetingTitle);
        if (parsed.meetingDate) setMeetingDate(parsed.meetingDate);
        if (parsed.participantsText) setParticipantsText(parsed.participantsText);
        setTranscript(parsed.transcript);
      }
    } catch {
      // Ignore storage read errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically preserve transcript draft locally so failures or reloads never lose it
  useEffect(() => {
    try {
      if (transcript.trim() || meetingTitle.trim()) {
        window.localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            meetingTitle,
            meetingDate,
            participantsText,
            transcript,
          })
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [meetingTitle, meetingDate, participantsText, transcript]);

  const [analysisPayload, setAnalysisPayload] =
    useState<AnalyzeResponsePayload | null>(null);
  const [draftTasks, setDraftTasks] = useState<ReviewDraftTask[]>([]);
  const [activeReportTab, setActiveReportTab] = useState<
    "summary" | "followup" | "details"
  >("summary");
  const [copiedReport, setCopiedReport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function loadPreset(presetId: string) {
    const preset = samplePresets.find((p) => p.id === presetId);
    if (!preset) return;
    setMeetingTitle(preset.meetingTitle);
    setMeetingDate(systemStatus.today);
    setParticipantsText(preset.participants.join(", "));
    setTranscript(preset.transcript);
    onUserIdentityChange(preset.defaultUserIdentity);
    setErrorState(null);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    // Clean simple VTT headers if present
    const cleaned = text.replace(/^WEBVTT\s*\r?\n/i, "").trim();
    setTranscript(cleaned);
    if (!meetingTitle.trim()) {
      setMeetingTitle(
        file.name.replace(/\.(txt|md|vtt|srt)$/i, "").replace(/[-_]+/g, " ")
      );
    }
    e.target.value = "";
  }

  function buildDraftTasksFromAnalysis(
    payload: AnalyzeResponsePayload
  ): ReviewDraftTask[] {
    const drafts: ReviewDraftTask[] = [];
    const addGroup = (
      items: AnalyzeResponsePayload["analysis"]["myActionItems"],
      category: TaskCategory
    ) => {
      items.forEach((item, index) => {
        const duplicateMatch = findDuplicateTask(
          {
            title: item.title,
            description: item.description,
            assignedPerson: item.assignedPerson,
          },
          existingTasks
        );
        const isSuggested = category === "suggested";
        const needsOwnershipConfirmation = item.assignmentType === "unclear";
        drafts.push({
          ...item,
          draftId: `${category}-${index}-${Date.now()}`,
          category,
          scheduledDate: systemStatus.today,
          // Uncheck duplicates, suggested actions, and unclear-ownership items by default
          selected:
            !duplicateMatch && !isSuggested && !needsOwnershipConfirmation,
          confirmed: !isSuggested && !needsOwnershipConfirmation,
          duplicateMatch,
        });
      });
    };

    addGroup(payload.analysis.myActionItems, "mine");
    addGroup(payload.analysis.otherActionItems, "other");
    addGroup(payload.analysis.suggestedActions, "suggested");
    return drafts;
  }

  async function runAnalysis() {
    setErrorState(null);
    setSaveError(null);

    if (!meetingTitle.trim()) {
      setErrorState({
        message: "Please enter a meeting title before analyzing.",
        retryable: false,
      });
      return;
    }
    if (transcript.trim().length < 30) {
      setErrorState({
        message:
          "Please paste or upload a meeting transcript (at least 30 characters).",
        retryable: false,
      });
      return;
    }

    setAnalyzing(true);
    setLoadingStageIndex(0);

    const interval = window.setInterval(() => {
      setLoadingStageIndex((prev) =>
        prev < LOADING_STAGES.length - 1 ? prev + 1 : prev
      );
    }, 850);

    try {
      const participants = participantsText
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingTitle: meetingTitle.trim(),
          meetingDate,
          userIdentity: userIdentity.trim() || "Me",
          participants,
          transcript: transcript.trim(),
          forceMock,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorState({
          message: data.error || "Meeting analysis failed. Your transcript has been preserved — please retry.",
          retryable: data.retryable !== false,
          attempts: Array.isArray(data.attempts) ? data.attempts : undefined,
        });
        return;
      }

      const payload = data as AnalyzeResponsePayload;
      setAnalysisPayload(payload);
      setDraftTasks(buildDraftTasksFromAnalysis(payload));
      setActiveReportTab("summary");
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error
            ? `Network error: ${err.message}`
            : "Failed to contact analysis endpoint.",
        retryable: true,
      });
    } finally {
      window.clearInterval(interval);
      setAnalyzing(false);
    }
  }

  function updateDraftTask(
    draftId: string,
    patch: Partial<ReviewDraftTask>
  ) {
    setDraftTasks((prev) =>
      prev.map((draft) => {
        if (draft.draftId !== draftId) return draft;
        const next = { ...draft, ...patch };
        // Re-check duplicates if title/owner/description changed
        if (
          patch.title !== undefined ||
          patch.assignedPerson !== undefined ||
          patch.description !== undefined
        ) {
          next.duplicateMatch = findDuplicateTask(
            {
              title: next.title,
              description: next.description,
              assignedPerson: next.assignedPerson,
            },
            existingTasks
          );
        }
        return next;
      })
    );
  }

  function confirmDraft(draftId: string) {
    setDraftTasks((prev) =>
      prev.map((draft) =>
        draft.draftId === draftId
          ? {
              ...draft,
              confirmed: true,
              assignmentType: draft.assignedPerson
                ? "explicit"
                : draft.assignmentType,
              selected: !draft.duplicateMatch,
            }
          : draft
      )
    );
  }

  function addManualDraftTask() {
    const newDraft: ReviewDraftTask = {
      draftId: `manual-${Date.now()}`,
      title: "",
      description: "",
      assignedPerson: userIdentity || null,
      assignmentType: userIdentity ? "explicit" : "unassigned",
      involvedPeople: [],
      category: "mine",
      assignmentConfidence: "high",
      priority: "medium",
      explicitDeadline: null,
      explicitDeadlineRaw: null,
      scheduledDate: systemStatus.today,
      sourceMeeting: meetingTitle.trim() || "Untitled Meeting",
      supportingContext: "Manually added during task review.",
      status: "pending",
      selected: true,
      confirmed: true,
      duplicateMatch: null,
    };
    setDraftTasks((prev) => [newDraft, ...prev]);
  }

  function removeDraftTask(draftId: string) {
    setDraftTasks((prev) => prev.filter((d) => d.draftId !== draftId));
  }

  async function handleCopyFollowUp() {
    if (!analysisPayload) return;
    await navigator.clipboard.writeText(analysisPayload.analysis.followUpReport);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  }

  const selectedDrafts = draftTasks.filter((d) => d.selected && d.title.trim());
  const duplicateDraftsCount = draftTasks.filter((d) => d.duplicateMatch).length;

  async function handleSaveMeetingAndTasks() {
    if (!analysisPayload) return;
    setSaving(true);
    setSaveError(null);

    try {
      const participants = participantsText
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);

      const tasksPayload = selectedDrafts.map((d) => ({
        title: d.title.trim(),
        description: d.description.trim() || d.title.trim(),
        assignedPerson: d.assignedPerson?.trim() || null,
        assignmentType: d.assignmentType,
        involvedPeople: d.involvedPeople ?? [],
        category: d.category,
        assignmentConfidence: d.assignmentConfidence,
        priority: d.priority,
        explicitDeadline: d.explicitDeadline?.trim() || null,
        explicitDeadlineRaw: d.explicitDeadlineRaw?.trim() || null,
        scheduledDate: d.scheduledDate || systemStatus.today,
        sourceMeeting: meetingTitle.trim(),
        supportingContext:
          d.supportingContext.trim() || "Extracted from meeting transcript.",
        status: d.status,
        confirmed: d.confirmed,
        // If user explicitly re-checked a flagged duplicate in review, honor their override;
        // otherwise server enforces duplicate protection strictly.
        allowDuplicate: Boolean(d.duplicateMatch && d.selected),
      }));

      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: meetingTitle.trim(),
          meetingDate,
          participants,
          userIdentity: userIdentity.trim() || "Me",
          transcript: transcript.trim(),
          analysis: analysisPayload.analysis,
          modelUsed: analysisPayload.modelUsed,
          isMock: analysisPayload.isMock,
          tasks: tasksPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.error || "Failed to save meeting and tasks.");
        return;
      }

      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }

      await onSaved({
        meetingId: data.meeting.id,
        savedCount: data.createdTasks?.length ?? 0,
        skippedDuplicatesCount: data.skippedDuplicates?.length ?? 0,
      });
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Unexpected error while saving."
      );
    } finally {
      setSaving(false);
    }
  }

  // PHASE 2: Analysis Report + Editable Task Review Workbench
  if (analysisPayload) {
    const { analysis } = analysisPayload;
    const myDrafts = draftTasks.filter((d) => d.category === "mine");
    const otherDrafts = draftTasks.filter((d) => d.category === "other");
    const suggestedDrafts = draftTasks.filter(
      (d) => d.category === "suggested"
    );

    const renderDraftCard = (draft: ReviewDraftTask) => (
      <div
        key={draft.draftId}
        className={`rounded-xl border p-4 transition ${
          draft.duplicateMatch
            ? "border-amber-300 bg-amber-50/40"
            : draft.selected
              ? "border-indigo-200 bg-white shadow-2xs"
              : "border-slate-200 bg-slate-50/60 opacity-80"
        }`}
      >
        {/* Duplicate warning */}
        {draft.duplicateMatch && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-100/70 px-3 py-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Possible duplicate prevented:</strong> matches active
                task &ldquo;{draft.duplicateMatch.existingTaskTitle}&rdquo; (
                {Math.round(draft.duplicateMatch.similarity * 100)}% similarity)
              </span>
            </div>
            <span className="text-[11px] font-medium text-amber-800">
              {draft.selected
                ? "Will create anyway (override)"
                : "Skipped by default"}
            </span>
          </div>
        )}

        {/* Ambiguous ownership OR suggested action confirmation prompt */}
        {(draft.assignmentType === "unclear" ||
          draft.category === "suggested") &&
          !draft.confirmed && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950">
              <div>
                <span className="font-semibold">
                  {draft.assignmentType === "unclear"
                    ? "Ownership unclear — confirm owner:"
                    : "Requires confirmation:"}
                </span>{" "}
                {draft.reasonForSuggestion ||
                  "Ownership was ambiguous in the discussion. Confirm the owner below before saving."}
              </div>
              <button
                type="button"
                onClick={() => confirmDraft(draft.draftId)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Check className="h-3.5 w-3.5" />
                Confirm & Include
              </button>
            </div>
          )}

        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={draft.selected}
            onChange={(e) =>
              updateDraftTask(draft.draftId, {
                selected: e.target.checked,
                confirmed: e.target.checked ? true : draft.confirmed,
              })
            }
            aria-label={`Include task ${draft.title}`}
            className="mt-1.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />

          <div className="flex-1 space-y-3">
            <div className="flex items-start gap-2">
              <input
                type="text"
                value={draft.title}
                onChange={(e) =>
                  updateDraftTask(draft.draftId, { title: e.target.value })
                }
                placeholder="Task title..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => removeDraftTask(draft.draftId)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                title="Remove draft"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <textarea
              value={draft.description}
              onChange={(e) =>
                updateDraftTask(draft.draftId, { description: e.target.value })
              }
              rows={2}
              placeholder="Task description..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            />

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <label className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <span>Owner</span>
                  {draft.assignmentType === "unclear" && (
                    <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                      UNCLEAR
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={draft.assignedPerson ?? ""}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      assignedPerson: e.target.value || null,
                      assignmentType: e.target.value.trim()
                        ? "explicit"
                        : "unassigned",
                    })
                  }
                  placeholder="Unassigned"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Group
                </label>
                <select
                  value={draft.category}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      category: e.target.value as TaskCategory,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="mine">Assigned to Me</option>
                  <option value="other">Other Participant</option>
                  <option value="suggested">Suggested</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Priority
                </label>
                <select
                  value={draft.priority}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      priority: e.target.value as TaskPriority,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Assignment Confidence
                </label>
                <select
                  value={draft.assignmentConfidence}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      assignmentConfidence: e.target
                        .value as AssignmentConfidence,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-2.5 w-2.5 text-indigo-500" />
                    Due Date
                  </span>
                  {draft.explicitDeadline && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftTask(draft.draftId, {
                          explicitDeadline: null,
                          explicitDeadlineRaw: null,
                        })
                      }
                      className="text-[9px] font-semibold text-slate-400 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  )}
                </label>
                <input
                  type="date"
                  value={draft.explicitDeadline ?? ""}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      explicitDeadline: e.target.value || null,
                      explicitDeadlineRaw: e.target.value || null,
                    })
                  }
                  title={
                    draft.explicitDeadlineRaw
                      ? `Extracted from "${draft.explicitDeadlineRaw}" relative to meeting date`
                      : "Only populated when an explicit deadline is stated in the meeting"
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {!draft.explicitDeadline && (
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    None stated (null)
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Scheduled Date
                </label>
                <input
                  type="date"
                  value={draft.scheduledDate}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      scheduledDate: e.target.value || systemStatus.today,
                    })
                  }
                  title="Daily dashboard display date (separate from due date)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {draft.involvedPeople && draft.involvedPeople.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-500">
                  People involved (collaborators):
                </span>
                {draft.involvedPeople.map((person) => (
                  <span
                    key={person}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700"
                  >
                    {person}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span className="italic">
                <strong className="not-italic text-slate-500">
                  Supporting context:
                </strong>{" "}
                &ldquo;{draft.supportingContext}&rdquo;
              </span>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Status:</span>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    updateDraftTask(draft.draftId, {
                      status: e.target.value as TaskStatus,
                    })
                  }
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="deferred">Deferred</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    );

    return (
      <div className="space-y-6">
        {/* Sticky Review Header */}
        <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setAnalysisPayload(null)}
              className="mt-0.5 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Back to transcript input"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900">
                  Review Analysis: {meetingTitle}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    analysisPayload.isMock
                      ? "bg-amber-100 text-amber-800"
                      : analysisPayload.fallbackUsed
                        ? "bg-sky-100 text-sky-800"
                        : "bg-indigo-100 text-indigo-800"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Processed by {analysisPayload.modelUsed}
                  {analysisPayload.fallbackUsed && " (Fallback)"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Review AI-extracted summaries, edit tasks, confirm suggested
                actions, and save to your workspace.
                {analysisPayload.fallbackUsed &&
                  ` Primary model (${analysisPayload.configuredModel}) was temporarily unavailable, so MeetFlow automatically switched to ${analysisPayload.modelUsed}.`}
                {analysisPayload.mockReason && ` (${analysisPayload.mockReason})`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={runAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-Analyze
            </button>
            <button
              type="button"
              onClick={handleSaveMeetingAndTasks}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Meeting & {selectedDrafts.length} Task
              {selectedDrafts.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>

        {saveError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {saveError}
          </div>
        )}

        {/* AI Structured Meeting Intelligence Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  ["summary", "Executive Summary & Insights"],
                  ["details", `Discussion Points (${analysis.discussionPoints.length})`],
                  ["followup", "Follow-Up Report"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveReportTab(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeReportTab === tab
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activeReportTab === "followup" && (
              <button
                type="button"
                onClick={handleCopyFollowUp}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedReport ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied Markdown
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3.5 w-3.5" />
                    Copy Report
                  </>
                )}
              </button>
            )}
          </div>

          <div className="p-5">
            {activeReportTab === "summary" && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Executive Summary
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                    {analysis.executiveSummary}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  {/* Decisions */}
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Decisions Made ({analysis.decisions.length})
                    </div>
                    {analysis.decisions.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No formal decisions explicitly recorded.
                      </p>
                    ) : (
                      <ul className="mt-2.5 space-y-2.5">
                        {analysis.decisions.map((d, i) => (
                          <li
                            key={i}
                            className="rounded-lg bg-white/90 p-2.5 text-xs shadow-2xs"
                          >
                            <div className="font-semibold text-slate-900">
                              {d.decision}
                            </div>
                            {d.rationale && (
                              <p className="mt-0.5 text-slate-600">
                                {d.rationale}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] italic text-slate-500">
                              &ldquo;{d.supportingContext}&rdquo;
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Blockers */}
                  <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      Blockers & Challenges ({analysis.blockers.length})
                    </div>
                    {analysis.blockers.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No explicit blockers surfaced.
                      </p>
                    ) : (
                      <ul className="mt-2.5 space-y-2.5">
                        {analysis.blockers.map((b, i) => (
                          <li
                            key={i}
                            className="rounded-lg bg-white/90 p-2.5 text-xs shadow-2xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {b.title}
                              </span>
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-700">
                                {b.impact}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600">
                              {b.description}
                            </p>
                            <p className="mt-1 text-[11px] italic text-slate-500">
                              &ldquo;{b.supportingContext}&rdquo;
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Unresolved Questions */}
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                      <HelpCircle className="h-4 w-4 text-amber-600" />
                      Unresolved Questions ({analysis.unresolvedQuestions.length})
                    </div>
                    {analysis.unresolvedQuestions.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No open unresolved questions detected.
                      </p>
                    ) : (
                      <ul className="mt-2.5 space-y-2.5">
                        {analysis.unresolvedQuestions.map((q, i) => (
                          <li
                            key={i}
                            className="rounded-lg bg-white/90 p-2.5 text-xs shadow-2xs"
                          >
                            <div className="font-semibold text-slate-900">
                              {q.question}
                            </div>
                            {q.context && (
                              <p className="mt-0.5 text-slate-600">
                                {q.context}
                              </p>
                            )}
                            {q.raisedByIfMentioned && (
                              <p className="mt-1 text-[11px] text-slate-500">
                                Raised by: {q.raisedByIfMentioned}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeReportTab === "details" && (
              <div className="space-y-3">
                {analysis.discussionPoints.map((dp, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {dp.topic}
                      </h3>
                      {dp.speakers.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {dp.speakers.map((s) => (
                            <span
                              key={s}
                              className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                      {dp.summary}
                    </p>
                    {dp.keyTakeaways.length > 0 && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                        {dp.keyTakeaways.map((kt, idx) => (
                          <li key={idx}>{kt}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeReportTab === "followup" && (
              <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
                {analysis.followUpReport}
              </pre>
            )}
          </div>
        </section>

        {/* Editable Task Review Workbench */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Editable Task Review Before Saving
              </h2>
              <p className="text-xs text-slate-500">
                Edit titles, owners, deadlines, or priorities before committing.{" "}
                {duplicateDraftsCount > 0 && (
                  <span className="font-semibold text-amber-700">
                    {duplicateDraftsCount} potential duplicate
                    {duplicateDraftsCount === 1 ? "" : "s"} flagged and
                    deselected automatically.
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={addManualDraftTask}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Manual Task
            </button>
          </div>

          {/* 1. Assigned to Me */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-700">
              <UserCheck className="h-4 w-4" />
              Action Items Assigned to Me ({userIdentity}) — {myDrafts.length}
            </div>
            {myDrafts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
                No explicit action items assigned to {userIdentity} were found
                in this transcript.
              </div>
            ) : (
              myDrafts.map(renderDraftCard)
            )}
          </div>

          {/* 2. Assigned to Other Participants */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700">
              <Users className="h-4 w-4" />
              Action Items Assigned to Other Participants — {otherDrafts.length}
            </div>
            {otherDrafts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
                No action items assigned to other participants were detected.
              </div>
            ) : (
              otherDrafts.map(renderDraftCard)
            )}
          </div>

          {/* 3. Suggested Actions (Requires Confirmation) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-700">
              <MessageSquare className="h-4 w-4" />
              Suggested Actions Requiring Confirmation —{" "}
              {suggestedDrafts.length}
            </div>
            {suggestedDrafts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
                No tentative or unassigned follow-up actions detected.
              </div>
            ) : (
              suggestedDrafts.map(renderDraftCard)
            )}
          </div>
        </section>
      </div>
    );
  }

  // PHASE 1: Meeting Transcript Import Form
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Analyze Meeting Transcript
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Powered by{" "}
            <span className="font-semibold text-indigo-700">
              {systemStatus.configuredModel}
            </span>
            {systemStatus.fallbackModel && (
              <>
                {" "}
                with automatic fallback to{" "}
                <span className="font-semibold text-slate-700">
                  {systemStatus.fallbackModel}
                </span>
              </>
            )}{" "}
            and strict JSON schema validation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.vtt,.srt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
          >
            <FileUp className="h-4 w-4 text-indigo-600" />
            Upload .txt / .vtt / .srt
          </button>
        </div>
      </div>

      {/* Sample Transcript Presets */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="text-xs font-semibold text-slate-700">
          Quick-load a sample meeting transcript:
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {samplePresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadPreset(preset.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Input Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label
              htmlFor="meeting-title-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Meeting Title *
            </label>
            <input
              id="meeting-title-input"
              type="text"
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
              placeholder="e.g., Q1 Checkout Latency & Launch Sync"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label
              htmlFor="meeting-date-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Meeting Date *
            </label>
            <input
              id="meeting-date-input"
              type="date"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="user-identity-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Your Name (for &ldquo;Assigned to Me&rdquo; matching) *
            </label>
            <input
              id="user-identity-input"
              type="text"
              value={userIdentity}
              onChange={(e) => onUserIdentityChange(e.target.value)}
              placeholder="e.g., Harsh"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label
              htmlFor="participants-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Participants (comma-separated, optional)
            </label>
            <input
              id="participants-input"
              type="text"
              value={participantsText}
              onChange={(e) => setParticipantsText(e.target.value)}
              placeholder="e.g., Harsh, Priya, Marcus, Elena"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="transcript-textarea"
              className="text-xs font-semibold text-slate-700"
            >
              Meeting Transcript *
            </label>
            <span className="text-[11px] text-slate-400">
              {transcript.length.toLocaleString()} chars ·{" "}
              {transcript
                .split(/\r?\n/)
                .filter((l) => l.trim().length > 0).length}{" "}
              lines
            </span>
          </div>
          <textarea
            id="transcript-textarea"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            rows={12}
            placeholder={`Paste speaker-labeled meeting transcript here, e.g.:\nHarsh: Let's finalize the deployment checklist before Friday.\nPriya: I will run the staging load test by 2026-12-12.`}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        {/* Mode & Submit Row */}
        <div className="mt-5 flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            {systemStatus.hasGeminiApiKey ? (
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={forceMock}
                  onChange={(e) => setForceMock(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>Use Mock Mode (skip live Gemini API call)</span>
              </label>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                <Sparkles className="h-3.5 w-3.5" />
                Mock Mode active (set{" "}
                <code className="font-mono font-semibold">GEMINI_API_KEY</code>{" "}
                in <code className="font-mono">.env.local</code> for live{" "}
                {systemStatus.configuredModel})
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={runAnalysis}
            disabled={analyzing}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing Transcript...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Analyze with {systemStatus.configuredModel}
              </>
            )}
          </button>
        </div>

        {/* Animated Loading Progress */}
        {analyzing && (
          <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-indigo-900">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              {LOADING_STAGES[loadingStageIndex]}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                style={{
                  width: `${((loadingStageIndex + 1) / LOADING_STAGES.length) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Error State with Retry & Preserved Transcript Confirmation */}
        {errorState && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-rose-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <div className="font-semibold">Unable to Complete Analysis</div>
                <p className="mt-0.5 text-xs text-rose-800">
                  {errorState.message}
                </p>
                {errorState.attempts && errorState.attempts.length > 0 && (
                  <p className="mt-1 text-[11px] text-rose-700/90">
                    Models tried:{" "}
                    {Array.from(
                      new Set(errorState.attempts.map((a) => a.model))
                    ).join(" → ")}{" "}
                    ({errorState.attempts.length} total attempt
                    {errorState.attempts.length === 1 ? "" : "s"}). Your
                    transcript is preserved safely above.
                  </p>
                )}
              </div>
            </div>
            {errorState.retryable && (
              <button
                type="button"
                onClick={runAnalysis}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Analysis
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
