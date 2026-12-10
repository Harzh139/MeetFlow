"use client";

import React, { useState } from "react";
import {
  Brain,
  Calendar,
  ExternalLink,
  Loader2,
  Quote,
  Search,
  Sparkles,
} from "lucide-react";
import type { MemoryQueryResult } from "@/types/meetflow";

interface MeetingMemoryViewProps {
  meetingsCount: number;
  onOpenMeeting: (meetingId: string) => void;
}

const EXAMPLE_QUERIES = [
  "What did we decide about Permissions Lab?",
  "What tasks did Chandan agree to complete?",
  "Which meetings discussed School News?",
  "What did I promise during recent meetings?",
  "What blockers are still unresolved?",
];

const MATCH_BADGE: Record<string, string> = {
  decision: "bg-emerald-50 text-emerald-700 border-emerald-200",
  blocker: "bg-rose-50 text-rose-700 border-rose-200",
  task: "bg-indigo-50 text-indigo-700 border-indigo-200",
  commitment: "bg-amber-50 text-amber-700 border-amber-200",
  summary: "bg-sky-50 text-sky-700 border-sky-200",
  transcript: "bg-slate-100 text-slate-700 border-slate-200",
};

export function MeetingMemoryView({
  meetingsCount,
  onOpenMeeting,
}: MeetingMemoryViewProps) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MemoryQueryResult | null>(null);

  async function runQuery(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 2) return;
    setQuery(trimmed);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/memory/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, limit: 8 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to search meeting memory.");
        return;
      }
      setResult(data as MemoryQueryResult);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to query meeting memory."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Meeting Memory
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Ask questions across {meetingsCount} recorded meeting
          {meetingsCount === 1 ? "" : "s"}. Retrieval-based search surfaces exact
          source meetings and supporting excerpts without fabricating history.
        </p>
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runQuery(query);
        }}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about past decisions, commitments, blockers, or owners..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Brain className="h-4 w-4" />
            )}
            Search Memory
          </button>
        </div>

        {/* Example Prompts */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Try:
          </span>
          {EXAMPLE_QUERIES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => runQuery(example)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Grounded Answer + Citations */}
      {result && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-2xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-indigo-700">
                <Sparkles className="h-4 w-4" />
                Grounded Answer
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>
                  {result.citations.length} excerpt
                  {result.citations.length === 1 ? "" : "s"} across{" "}
                  {result.matchedMeetingsCount} meeting
                  {result.matchedMeetingsCount === 1 ? "" : "s"}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px]">
                  {result.modelUsed}
                </span>
              </div>
            </div>
            <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
              {result.answer}
            </div>
          </div>

          {result.citations.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Source Meetings & Supporting Excerpts
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {result.citations.map((citation, idx) => (
                  <div
                    key={`${citation.meetingId}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {citation.meetingTitle}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {citation.meetingDate}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              MATCH_BADGE[citation.matchType] ??
                              MATCH_BADGE.transcript
                            }`}
                          >
                            {citation.matchType}
                          </span>
                        </div>
                      </div>
                      {citation.meetingId !== "manual" && (
                        <button
                          type="button"
                          onClick={() => onOpenMeeting(citation.meetingId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <div className="mt-3 flex gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                      <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>{citation.excerpt}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
