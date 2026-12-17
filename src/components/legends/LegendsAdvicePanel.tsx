"use client";

import React from "react";
import {
  AlertCircle,
  Compass,
  Crown,
  Flame,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { LegendId, LegendsAdviceResponse } from "@/types/meetflow";
import { LEGEND_BY_ID } from "@/lib/legends";

interface LegendsAdvicePanelProps {
  advice: LegendsAdviceResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onSelectLegend?: (legendId: LegendId) => void;
}

const ICON_MAP: Record<LegendId, React.ComponentType<{ className?: string }>> = {
  tribal_chief: Crown,
  chase_master: Flame,
  captain: Compass,
};

const ORDER: LegendId[] = ["tribal_chief", "chase_master", "captain"];

export function LegendsAdvicePanel({
  advice,
  loading,
  error,
  onRefresh,
  onSelectLegend,
}: LegendsAdvicePanelProps) {
  return (
    <section className="mf-card overflow-hidden p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--mf-border)] pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--mf-accent-text)]">
            <Sparkles className="h-3.5 w-3.5" />
            Real-Data Tactical Perspectives
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-[var(--mf-text)]">
            What Would the Legends Do?
          </h2>
          <p className="mt-1 text-xs text-[var(--mf-text-secondary)]">
            Three fictional, inspired-by leadership lenses analyzing your actual MeetFlow tasks, meetings, blockers, and commitments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {advice ? "Refresh Perspectives" : "Ask the Legends"}
        </button>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {ORDER.map((id) => (
            <div
              key={id}
              className="h-48 animate-pulse rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-4"
            >
              <div className="h-3 w-28 rounded bg-white/10" />
              <div className="mt-3 h-4 w-44 rounded bg-white/10" />
              <div className="mt-4 space-y-2">
                <div className="h-3 w-full rounded bg-white/10" />
                <div className="h-3 w-5/6 rounded bg-white/10" />
                <div className="h-3 w-2/3 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-950/30 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <div className="text-xs font-semibold text-rose-200">
                Could not generate Legends&apos; Advice
              </div>
              <p className="mt-0.5 text-xs text-rose-200/80">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="mf-btn-secondary shrink-0 px-3 py-1.5 text-xs font-semibold"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Empty / Initial Prompt State */}
      {!loading && !error && !advice && (
        <div className="mt-5 rounded-xl border border-dashed border-[var(--mf-border-strong)] bg-[var(--mf-bg-subtle)] p-6 text-center">
          <p className="text-xs text-[var(--mf-text-secondary)]">
            Click <strong className="text-[var(--mf-text)]">Ask the Legends</strong> to analyze your live tasks, commitments, meetings, and blockers from all three angles.
          </p>
        </div>
      )}

      {/* Populated 3 Perspectives */}
      {!loading && !error && advice && (
        <>
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {ORDER.map((legendId) => {
              const item = advice.perspectives[legendId];
              const theme = LEGEND_BY_ID[legendId];
              const Icon = ICON_MAP[legendId];
              return (
                <article
                  key={legendId}
                  style={{
                    background: theme.palette.surface,
                    borderColor: theme.palette.border,
                  }}
                  className="flex flex-col justify-between rounded-xl border p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em]"
                        style={{ color: theme.palette.primary }}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {item.label}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-400">
                        Inspired by {item.inspirationTheme}
                      </span>
                    </div>

                    <p className="mt-2 text-xs font-semibold text-white">
                      {item.question}
                    </p>

                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-200/90">
                      {item.advice}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
                    <div className="rounded-lg bg-black/35 px-3 py-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Next Move
                      </div>
                      <div
                        className="mt-0.5 text-xs font-semibold"
                        style={{ color: theme.palette.badgeText }}
                      >
                        {item.actionFocus}
                      </div>
                    </div>

                    {item.groundedSignals.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.groundedSignals.map((sig) => (
                          <span
                            key={sig}
                            className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300"
                          >
                            {sig}
                          </span>
                        ))}
                      </div>
                    )}

                    {onSelectLegend && (
                      <button
                        type="button"
                        onClick={() => onSelectLegend(legendId)}
                        className="text-[11px] font-semibold hover:underline"
                        style={{ color: theme.palette.primary }}
                      >
                        Open {theme.roomTitle} →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mf-text-muted)]">
            <span>{advice.disclaimer}</span>
            <span className="tabular-nums">
              Engine: {advice.modelUsed}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
