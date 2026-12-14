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
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { CommitmentRecord, CommitmentStatus } from "@/types/meetflow";
import { addCalendarDays } from "@/lib/rollover";
import {
  HeadOfTableEmblem,
  TribalPatternOverlay,
} from "@/components/arena/ArenaGraphics";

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
  const [filter, setFilter] = useState<
    "open" | "approaching" | "overdue" | "completed" | "all"
  >("open");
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
      if (filter === "open")
        return c.status === "open" || c.status === "at_risk";
      if (filter === "completed") return c.status === "completed";
      if (filter === "overdue") {
        return (
          (c.status === "open" || c.status === "at_risk") &&
          c.expectedDeadline !== null &&
          c.expectedDeadline < today
        );
      }
      if (filter === "approaching") {
        return (
          (c.status === "open" || c.status === "at_risk") &&
          c.expectedDeadline !== null &&
          c.expectedDeadline >= today &&
          c.expectedDeadline <= threeDaysOut
        );
      }
      return true;
    });
  }, [commitments, filter, today, threeDaysOut]);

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
        supportingContext: "Logged manually in Player Contracts",
      });
      setNewText("");
      setNewDeadline("");
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  }

  const fulfillmentRate =
    commitments.length > 0
      ? Math.round((stats.completed / commitments.length) * 100)
      : 100;

  return (
    <div className="space-y-6">
      {/* Tribal Chief Accountability Header */}
      <section className="arena-head-of-table p-6">
        <TribalPatternOverlay className="absolute right-0 bottom-0 h-28 w-72 text-amber-400 opacity-45" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              <HeadOfTableEmblem className="h-3.5 w-3.5" />
              Acknowledge Your Responsibilities
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--mf-text)]">
              Player Contracts
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[var(--mf-text-secondary)]">
              Every explicit promise made in Team Huddles. Own what you committed to, track who is waiting, and close contracts on time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="mf-btn-primary inline-flex shrink-0 items-center gap-2 px-4 py-2.5 text-xs font-semibold sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Log Contract
          </button>
        </div>
      </section>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <div className="mf-card p-4">
          <div className="text-xs font-medium text-[var(--mf-text-secondary)]">
            Pending Ownership
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--mf-text)]">
            {stats.open}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
            Active promises
          </p>
        </div>
        <div className="mf-card border-amber-500/25 p-4">
          <div className="text-xs font-medium text-amber-300">Due Soon (3d)</div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-amber-300">
            {stats.approaching}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
            Approaching deadline
          </p>
        </div>
        <div className="mf-card border-red-500/30 p-4">
          <div className="text-xs font-medium text-red-300">Overdue</div>
          <div
            className={`mt-2 text-2xl font-bold tabular-nums ${
              stats.overdue > 0 ? "text-red-400" : "text-[var(--mf-text)]"
            }`}
          >
            {stats.overdue}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
            Needs immediate follow-up
          </p>
        </div>
        <div className="mf-card border-emerald-500/25 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-300">
              Fulfilled
            </span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-400">
            {stats.completed}
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--mf-text-muted)]">
            {fulfillmentRate}% fulfillment rate
          </p>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="mf-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--mf-accent-text)]">
            Log New Player Contract
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="e.g. Deliver updated launch timeline to design"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              className="mf-input px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="mf-input px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="mf-input px-3 py-2 text-sm"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="mf-btn-secondary px-3.5 py-1.5 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="mf-btn-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Contract"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["open", `Pending (${stats.open})`],
            ["approaching", `Due Soon (${stats.approaching})`],
            ["overdue", `Overdue (${stats.overdue})`],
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
                ? "border border-[var(--mf-accent-border)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                : "border border-[var(--mf-border)] bg-[var(--mf-surface)] text-[var(--mf-text-secondary)] hover:bg-[var(--mf-surface-hover)] hover:text-[var(--mf-text)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Contracts List */}
      {filtered.length === 0 ? (
        <div className="mf-card p-10 text-center">
          <Handshake className="mx-auto h-8 w-8 text-[var(--mf-text-muted)]" />
          <p className="mt-2.5 text-sm font-medium text-[var(--mf-text)]">
            No Player Contracts in this view
          </p>
          <p className="mt-1 text-xs text-[var(--mf-text-muted)]">
            Commitments are automatically extracted whenever you analyze or sync a Team Huddle.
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
                className={`mf-card mf-card-hover p-4 ${
                  isOverdue
                    ? "border-red-500/40"
                    : isApproaching
                      ? "border-amber-500/35"
                      : c.status === "completed"
                        ? "border-emerald-500/25 opacity-80"
                        : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCommitment(c.id, {
                          status:
                            c.status === "completed" ? "open" : "completed",
                        })
                      }
                      className="mt-0.5 text-[var(--mf-text-muted)] transition hover:text-emerald-400"
                      title={
                        c.status === "completed"
                          ? "Mark pending"
                          : "Mark fulfilled"
                      }
                    >
                      {c.status === "completed" ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            c.status === "completed"
                              ? "line-through text-[var(--mf-text-muted)]"
                              : "text-[var(--mf-text)]"
                          }`}
                        >
                          {c.commitment}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            c.status === "completed"
                              ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                              : isOverdue
                                ? "border border-red-500/35 bg-red-500/15 text-red-300"
                                : isApproaching
                                  ? "border border-amber-500/35 bg-amber-500/15 text-amber-300"
                                  : "border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text-secondary)]"
                          }`}
                        >
                          {c.status === "completed"
                            ? "Fulfilled"
                            : isOverdue
                              ? "Overdue"
                              : isApproaching
                                ? "Due Soon"
                                : c.status === "at_risk"
                                  ? "At Risk"
                                  : "Pending"}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-[var(--mf-text-muted)]">
                        <span>
                          Committed by:{" "}
                          <strong className="font-semibold text-[var(--mf-text-secondary)]">
                            {c.owner}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          Huddle: {c.sourceMeeting} ({c.meetingDate})
                        </span>
                        {c.expectedDeadline && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                              isOverdue
                                ? "bg-red-500/15 text-red-300"
                                : isApproaching
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-[var(--mf-bg-subtle)] text-[var(--mf-text-secondary)]"
                            }`}
                          >
                            {isOverdue && (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            <Calendar className="h-3 w-3" />
                            Deadline: {c.expectedDeadline}
                          </span>
                        )}
                      </div>

                      {c.supportingContext && (
                        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-2 text-xs text-[var(--mf-text-secondary)]">
                          <Quote className="mt-0.5 h-3 w-3 shrink-0 text-[var(--mf-accent-text)]" />
                          <span>{c.supportingContext}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={c.status}
                      onChange={(e) =>
                        void onUpdateCommitment(c.id, {
                          status: e.target.value as CommitmentStatus,
                        })
                      }
                      aria-label={`Status for ${c.commitment}`}
                      className="mf-input hidden px-2 py-1 text-[11px] sm:block"
                    >
                      <option value="open">Pending</option>
                      <option value="at_risk">At Risk</option>
                      <option value="completed">Fulfilled</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                    {c.sourceMeetingId && (
                      <button
                        type="button"
                        onClick={() => onOpenMeeting(c.sourceMeetingId!)}
                        className="rounded-lg border border-[var(--mf-border)] p-1.5 text-[var(--mf-text-muted)] transition hover:border-[var(--mf-accent-border)] hover:text-[var(--mf-accent-text)]"
                        title="Open source Team Huddle"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCommitment(c.id)}
                      className="rounded-lg border border-[var(--mf-border)] p-1.5 text-[var(--mf-text-muted)] transition hover:border-red-500/35 hover:bg-red-500/15 hover:text-red-400"
                      title="Remove contract"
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
