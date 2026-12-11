"use client";

import React, { useState } from "react";
import { RotateCcw } from "lucide-react";

type Difficulty = "easy" | "medium" | "hard";
type Cell = "X" | "O" | null;

interface TicTacToeGameProps {
  isPaused: boolean;
  isLocked: boolean;
  stats: Record<string, number>;
  onResult: (outcome: "win" | "loss" | "draw") => void;
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: Cell[]): { winner: "X" | "O" | "draw" | null; line: number[] } {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a] as "X" | "O", line };
    }
  }
  if (board.every((c) => c !== null)) {
    return { winner: "draw", line: [] };
  }
  return { winner: null, line: [] };
}

function minimax(board: Cell[], isMaximizing: boolean, depth: number): number {
  const { winner } = checkWinner(board);
  if (winner === "O") return 10 - depth;
  if (winner === "X") return depth - 10;
  if (winner === "draw") return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = "O";
        best = Math.max(best, minimax(board, false, depth + 1));
        board[i] = null;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = "X";
        best = Math.min(best, minimax(board, true, depth + 1));
        board[i] = null;
      }
    }
    return best;
  }
}

function chooseAiMove(board: Cell[], difficulty: Difficulty): number {
  const empty = board
    .map((v, i) => (v === null ? i : -1))
    .filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  if (difficulty === "easy") {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  if (difficulty === "medium") {
    // Win if possible, else block X win, else 50% center/random
    for (const i of empty) {
      const copy = [...board];
      copy[i] = "O";
      if (checkWinner(copy).winner === "O") return i;
    }
    for (const i of empty) {
      const copy = [...board];
      copy[i] = "X";
      if (checkWinner(copy).winner === "X") return i;
    }
    if (empty.includes(4) && Math.random() < 0.65) return 4;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Hard: optimal Minimax
  let bestScore = -Infinity;
  let bestMove = empty[0];
  for (const i of empty) {
    const copy = [...board];
    copy[i] = "O";
    const score = minimax(copy, false, 0);
    if (score > bestScore) {
      bestScore = score;
      bestMove = i;
    }
  }
  return bestMove;
}

export function TicTacToeGame({
  isPaused,
  isLocked,
  stats,
  onResult,
}: TicTacToeGameProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [localRecord, setLocalRecord] = useState({ wins: 0, losses: 0, draws: 0 });

  const { winner, line } = checkWinner(board);

  function restart() {
    setBoard(Array(9).fill(null));
  }

  function handleCellClick(index: number) {
    if (isPaused || isLocked || winner || board[index]) return;

    const afterPlayer = [...board];
    afterPlayer[index] = "X";
    const playerCheck = checkWinner(afterPlayer);

    if (playerCheck.winner) {
      setBoard(afterPlayer);
      const outcome = playerCheck.winner === "X" ? "win" : "draw";
      setLocalRecord((r) => ({
        ...r,
        wins: r.wins + (outcome === "win" ? 1 : 0),
        draws: r.draws + (outcome === "draw" ? 1 : 0),
      }));
      onResult(outcome);
      return;
    }

    const aiIdx = chooseAiMove(afterPlayer, difficulty);
    if (aiIdx !== -1) {
      afterPlayer[aiIdx] = "O";
    }
    setBoard(afterPlayer);

    const aiCheck = checkWinner(afterPlayer);
    if (aiCheck.winner) {
      const outcome = aiCheck.winner === "O" ? "loss" : "draw";
      setLocalRecord((r) => ({
        ...r,
        losses: r.losses + (outcome === "loss" ? 1 : 0),
        draws: r.draws + (outcome === "draw" ? 1 : 0),
      }));
      onResult(outcome);
    }
  }

  const totalWins = Math.max(stats.wins ?? 0, localRecord.wins);
  const totalLosses = Math.max(stats.losses ?? 0, localRecord.losses);
  const totalDraws = Math.max(stats.draws ?? 0, localRecord.draws);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full max-w-[340px] flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-1">
          {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDifficulty(d);
                restart();
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                difficulty === d
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={restart}
          disabled={isLocked}
          className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Round
        </button>
      </div>

      {/* Scoreboard */}
      <div className="grid w-full max-w-[340px] grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 py-2">
          <div className="text-[10px] uppercase text-emerald-300">Wins</div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-emerald-200">
            {totalWins}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] py-2">
          <div className="text-[10px] uppercase text-[var(--mf-text-muted)]">Draws</div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-[var(--mf-text)]">
            {totalDraws}
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 py-2">
          <div className="text-[10px] uppercase text-rose-300">Losses</div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-rose-200">
            {totalLosses}
          </div>
        </div>
      </div>

      {/* 3x3 Board */}
      <div className="grid aspect-square w-full max-w-[300px] grid-cols-3 gap-2.5 rounded-2xl border border-[var(--mf-border-strong)] bg-[#0b0b12] p-3">
        {board.map((cell, idx) => {
          const isWinCell = line.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              disabled={Boolean(cell) || Boolean(winner) || isPaused || isLocked}
              className={`flex items-center justify-center rounded-xl border text-3xl font-bold transition ${
                isWinCell
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                  : cell === "X"
                    ? "border-violet-500/35 bg-violet-500/15 text-violet-300"
                    : cell === "O"
                      ? "border-sky-500/35 bg-sky-500/15 text-sky-300"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
              }`}
              aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ""}`}
            >
              {cell}
            </button>
          );
        })}
      </div>

      <div className="min-h-[24px] text-sm font-medium text-[var(--mf-text)]">
        {winner === "X"
          ? "You won!"
          : winner === "O"
            ? "Computer won this round."
            : winner === "draw"
              ? "It's a draw!"
              : "Your turn (X)"}
      </div>
    </div>
  );
}
