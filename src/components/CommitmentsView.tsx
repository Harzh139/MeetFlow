"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  ExternalLink,
  Handshake,
  Plus,
  Quote,
  Trash2,
} from "lucide-react";
import type { CommitmentRecord, CommitmentStatus } from "@/types/meetflow";
import { addCalendarDays } from "@/lib/rollover";

interface CommitmentsViewProps {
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

export function CommitmentsView({
  commitments,
  today,
  userIdentity,
  onCreateCommitment,
  onUpdateCommitment,
  onDeleteCommitment,
  onOpenMeeting,
}: CommitmentsViewProps) {
  const [filter, setFilter] = useState<"open" | "approaching" | "completed" | "all">("open");
  const [showAdd, setShowAdd] = useState(false);
  const [newText, setNewText] = useState("");
  const [newOwner, setNewOwner] = useState(userIdentity);
  const [newDeadline, setNewDeadline] = useState("");
  const [saving, setSaving] = useState(false);

  const threeDaysOut = useMemo(() => addCalendarDays(today, 3), [today]);

  const stats = useMemo(() => {
    let open = 0;
    let approaching = 0;
    let overdue = 0;
    let completed = 0;

    for (const c of commitments) {
      if (c.status === "completed") {
        completed++;
      } else if (c.status === "open" || c.status === "at_risk") {
        open++;
        if (c.expectedDeadline) {
          if (c.expectedDeadline < today) overdue++;
          else if (c.expectedDeadline <= threeDaysOut) approaching++;
        }
      }
    }
    return { open, approaching, overdue, completed };
  }, [commitments, today, threeDaysOut]);

  const filtered = useMemo(() => {
    return commitments.filter((c) => {
      if (filter === "open") return c.status === "open" || c.status === "at_risk";
      if (filter === "completed") return c.status === "completed";
      if (filter === "approaching") {
        return (
          (c.status === "open" || c.status === "at_risk") &&
          c.expectedDeadline !== null &&
          c.expectedDeadline <= threeDaysOut
        );
      }
      return true;
    });
  }, [commitments, filter, threeDaysOut]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newText.trim()) return;
    setSaving(true);
    try {
      await onCreateCommitment({
        commitment: newText.trim(),
        owner: newOwner.trim() || userIdentity,
        meetingDate: today,
        expectedDeadline: newDeadline.trim() || null,
        supportingContext: "Logged manually in MeetFlow",
      });
      setNewText("");
      setNewDeadline("");
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Commitment Tracker
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Explicit promises made during meetings — hypotheticals and tentative
            suggestions are automatically excluded.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Log Commitment
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Open Promises</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{stats.open}</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-xs font-semibold text-amber-700">Due Within 3 Days</div>
          <div className="mt-1.5 text-2xl font-bold text-amber-900">{stats.approaching}</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
          <div className="text-xs font-semibold text-rose-700">Past Expected Date</div>
          <div className="mt-1.5 text-2xl font-bold text-rose-900">{stats.overdue}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-xs font-semibold text-emerald-700">Fulfilled</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-900">{stats.completed}</div>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="e.g. Share updated Permissions Lab prompt"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Commitment"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["open", `Unresolved (${stats.open})`],
            ["approaching", `Approaching / Overdue (${stats.approaching + stats.overdue})`],
            ["completed", `Fulfilled (${stats.completed})`],
            ["all", `All (${commitments.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === id
                ? "bg-indigo-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Commitments List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Handshake className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-600">
            No commitments in this view.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Commitments are automatically extracted whenever you analyze or sync a
            meeting.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => {
            const isOverdue =
              c.status !== "completed" &&
              c.expectedDeadline !== null &&
              c.expectedDeadline < today;
            const isApproaching =
              !isOverdue &&
              c.status !== "completed" &&
              c.expectedDeadline !== null &&
              c.expectedDeadline <= threeDaysOut;

            return (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCommitment(c.id, {
                          status: c.status === "completed" ? "open" : "completed",
                        })
                      }
                      className="mt-0.5 text-slate-400 hover:text-emerald-600"
                      title={
                        c.status === "completed"
                          ? "Mark unresolved"
                          : "Mark fulfilled"
                      }
                    >
                      {c.status === "completed" ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div>
                      <div
                        className={`text-sm font-semibold ${
                          c.status === "completed"
                            ? "text-slate-400 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {c.commitment}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{c.owner}</span>
                        <span>•</span>
                        <span>{c.sourceMeeting}</span>
                        <span>({c.meetingDate})</span>
                        {c.expectedDeadline && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                              isOverdue
                                ? "bg-rose-100 text-rose-700"
                                : isApproaching
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isOverdue && <AlertTriangle className="h-3 w-3" />}
                            <Calendar className="h-3 w-3" />
                            Expected: {c.expectedDeadline}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        <Quote className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                        <span>{c.supportingContext}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {c.sourceMeetingId && (
                      <button
                        type="button"
                        onClick={() => onOpenMeeting(c.sourceMeetingId!)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
                        title="View source meeting"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCommitment(c.id)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete commitment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
