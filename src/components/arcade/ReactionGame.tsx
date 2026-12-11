"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Zap } from "lucide-react";

type Phase = "idle" | "waiting" | "ready" | "early" | "result";

interface ReactionGameProps {
  isPaused: boolean;
  isLocked: boolean;
  bestMs: number;
  onBestMs: (ms: number) => void;
}

export function ReactionGame({
  isPaused,
  isLocked,
  bestMs,
  onBestMs,
}: ReactionGameProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [attempts, setAttempts] = useState<number[]>([]);

  const timeoutRef = useRef<number | null>(null);
  const readyAtRef = useRef<number>(0);

  function clearTimer() {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }

  useEffect(() => {
    if (isPaused || isLocked) {
      clearTimer();
      if (phase === "waiting" || phase === "ready") {
        setPhase("idle");
      }
    }
    return clearTimer;
  }, [isPaused, isLocked, phase]);

  function startRound() {
    if (isPaused || isLocked) return;
    clearTimer();
    setPhase("waiting");
    const delayMs = 1500 + Math.floor(Math.random() * 2800);
    timeoutRef.current = window.setTimeout(() => {
      readyAtRef.current = performance.now();
      setPhase("ready");
    }, delayMs);
  }

  function handlePadPress() {
    if (isPaused || isLocked) return;
    if (phase === "idle" || phase === "result" || phase === "early") {
      startRound();
      return;
    }
    if (phase === "waiting") {
      clearTimer();
      setPhase("early");
      return;
    }
    if (phase === "ready") {
      const elapsed = Math.max(1, Math.round(performance.now() - readyAtRef.current));
      setLastMs(elapsed);
      setAttempts((prev) => [elapsed, ...prev].slice(0, 8));
      setPhase("result");
      onBestMs(elapsed);
    }
  }

  const avgMs =
    attempts.length > 0
      ? Math.round(attempts.reduce((a, b) => a + b, 0) / attempts.length)
      : null;

  const displayedBest =
    bestMs > 0
      ? Math.min(bestMs, ...(attempts.length > 0 ? attempts : [bestMs]))
      : attempts.length > 0
        ? Math.min(...attempts)
        : 0;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full max-w-[440px] items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-semibold tabular-nums text-[var(--mf-text)]">
            Best: {displayedBest > 0 ? `${displayedBest} ms` : "—"}
          </span>
          {avgMs !== null && (
            <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-medium tabular-nums text-[var(--mf-text-secondary)]">
              Avg: {avgMs} ms
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            clearTimer();
            setPhase("idle");
            setLastMs(null);
            setAttempts([]);
          }}
          className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <button
        type="button"
        onClick={handlePadPress}
        disabled={isPaused || isLocked}
        className={`flex h-56 w-full max-w-[440px] flex-col items-center justify-center rounded-2xl border p-6 text-center transition-all select-none ${
          phase === "ready"
            ? "border-emerald-400 bg-emerald-500/25 text-emerald-100 shadow-[0_0_32px_rgba(16,185,129,0.3)]"
            : phase === "waiting"
              ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
              : phase === "early"
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                : "border-[var(--mf-border-strong)] bg-[#0f0f17] text-[var(--mf-text)] hover:border-[var(--mf-accent-border)]"
        }`}
      >
        <Zap
          className={`h-9 w-9 ${
            phase === "ready" ? "text-emerald-300" : "text-[var(--mf-accent-text)]"
          }`}
        />
        <div className="mt-3 text-xl font-bold">
          {phase === "idle" && "Click to Start"}
          {phase === "waiting" && "Wait for green..."}
          {phase === "ready" && "CLICK NOW!"}
          {phase === "early" && "Too early! Click to retry"}
          {phase === "result" && `${lastMs} ms`}
        </div>
        <p className="mt-1.5 text-xs opacity-80">
          {phase === "idle" && "Test your reflex speed in milliseconds"}
          {phase === "waiting" && "Hold steady until the panel flashes emerald"}
          {phase === "ready" && "Tap as fast as you can!"}
          {phase === "early" && "Wait until the screen turns green"}
          {phase === "result" && "Click anywhere on this panel for the next round"}
        </p>
      </button>

      {attempts.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {attempts.map((ms, idx) => (
            <span
              key={idx}
              className="rounded-full border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--mf-text-secondary)]"
            >
              {ms} ms
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
