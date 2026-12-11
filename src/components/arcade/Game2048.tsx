"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Undo2 } from "lucide-react";

interface Game2048Props {
  isPaused: boolean;
  isLocked: boolean;
  bestScore: number;
  onScoreSaved: (score: number) => void;
}

type Board = number[][];
type Dir = "UP" | "DOWN" | "LEFT" | "RIGHT";

function emptyBoard(): Board {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function addRandomTile(board: Board): Board {
  const next = board.map((r) => [...r]);
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (next[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return next;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function createInitialBoard(): Board {
  return addRandomTile(addRandomTile(emptyBoard()));
}

function slideRowLeft(row: number[]): { row: number[]; gained: number; moved: boolean } {
  const nonZero = row.filter((n) => n !== 0);
  const merged: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      merged.push(val);
      gained += val;
      i++;
    } else {
      merged.push(nonZero[i]);
    }
  }
  while (merged.length < 4) merged.push(0);
  const moved = merged.some((v, idx) => v !== row[idx]);
  return { row: merged, gained, moved };
}

function rotateClockwise(b: Board): Board {
  const next = emptyBoard();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      next[c][3 - r] = b[r][c];
    }
  }
  return next;
}

function moveBoard(board: Board, dir: Dir): { board: Board; gained: number; moved: boolean } {
  let working = board.map((r) => [...r]);
  const rotations = dir === "LEFT" ? 0 : dir === "DOWN" ? 1 : dir === "RIGHT" ? 2 : 3;
  for (let i = 0; i < rotations; i++) working = rotateClockwise(working);

  let gained = 0;
  let moved = false;
  const shifted = working.map((row) => {
    const res = slideRowLeft(row);
    gained += res.gained;
    if (res.moved) moved = true;
    return res.row;
  });

  let result = shifted;
  for (let i = 0; i < (4 - rotations) % 4; i++) {
    result = rotateClockwise(result);
  }
  return { board: result, gained, moved };
}

function canMove(board: Board): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (board[r][c] === 0) return true;
      if (c < 3 && board[r][c] === board[r][c + 1]) return true;
      if (r < 3 && board[r][c] === board[r + 1][c]) return true;
    }
  }
  return false;
}

const TILE_COLORS: Record<number, string> = {
  0: "bg-white/[0.04] text-transparent",
  2: "bg-zinc-800 text-zinc-100",
  4: "bg-zinc-700 text-zinc-50",
  8: "bg-indigo-600/80 text-white",
  16: "bg-indigo-500 text-white",
  32: "bg-violet-600 text-white",
  64: "bg-violet-500 text-white",
  128: "bg-fuchsia-600 text-white",
  256: "bg-fuchsia-500 text-white",
  512: "bg-amber-500 text-zinc-950",
  1024: "bg-amber-400 text-zinc-950",
  2048: "bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.6)]",
};

export function Game2048({
  isPaused,
  isLocked,
  bestScore,
  onScoreSaved,
}: Game2048Props) {
  const [board, setBoard] = useState<Board>(() => createInitialBoard());
  const [score, setScore] = useState(0);
  const [prevState, setPrevState] = useState<{ board: Board; score: number } | null>(
    null
  );
  const [gameOver, setGameOver] = useState(false);
  const [won, setWon] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const savedHighRef = useRef(bestScore);

  const restart = useCallback(() => {
    setBoard(createInitialBoard());
    setScore(0);
    setPrevState(null);
    setGameOver(false);
    setWon(false);
  }, []);

  const performMove = useCallback(
    (dir: Dir) => {
      if (isPaused || isLocked || gameOver) return;
      const res = moveBoard(board, dir);
      if (!res.moved) return;

      setPrevState({ board: board.map((r) => [...r]), score });
      const withTile = addRandomTile(res.board);
      const nextScore = score + res.gained;
      setBoard(withTile);
      setScore(nextScore);

      if (nextScore > savedHighRef.current) {
        savedHighRef.current = nextScore;
        onScoreSaved(nextScore);
      }

      if (withTile.some((row) => row.includes(2048))) {
        setWon(true);
      }
      if (!canMove(withTile)) {
        setGameOver(true);
        if (nextScore > 0) onScoreSaved(nextScore);
      }
    },
    [board, score, isPaused, isLocked, gameOver, onScoreSaved]
  );

  const handleUndo = useCallback(() => {
    if (!prevState || isPaused || isLocked) return;
    setBoard(prevState.board);
    setScore(prevState.score);
    setPrevState(null);
    setGameOver(false);
  }, [prevState, isPaused, isLocked]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (isPaused || isLocked) return;
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") {
        e.preventDefault();
        performMove("LEFT");
      } else if (key === "arrowright" || key === "d") {
        e.preventDefault();
        performMove("RIGHT");
      } else if (key === "arrowup" || key === "w") {
        e.preventDefault();
        performMove("UP");
      } else if (key === "arrowdown" || key === "s") {
        e.preventDefault();
        performMove("DOWN");
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [performMove, isPaused, isLocked]);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full max-w-[360px] items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-semibold tabular-nums text-[var(--mf-text)]">
            Score: {score}
          </span>
          <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-medium tabular-nums text-[var(--mf-text-secondary)]">
            Best: {Math.max(bestScore, score)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!prevState || isLocked || isPaused}
            className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40"
            title="Undo last move"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={restart}
            disabled={isLocked}
            className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New
          </button>
        </div>
      </div>

      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = t.clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            performMove(dx > 0 ? "RIGHT" : "LEFT");
          } else {
            performMove(dy > 0 ? "DOWN" : "UP");
          }
        }}
        className="relative grid aspect-square w-full max-w-[360px] select-none grid-cols-4 gap-2.5 rounded-2xl border border-[var(--mf-border-strong)] bg-[#0b0b12] p-3 touch-none"
      >
        {board.flat().map((val, idx) => (
          <div
            key={idx}
            className={`flex items-center justify-center rounded-xl font-bold tabular-nums transition-all duration-100 ${
              val >= 1024 ? "text-lg" : val >= 128 ? "text-xl" : "text-2xl"
            } ${TILE_COLORS[val] ?? "bg-emerald-300 text-zinc-950"}`}
          >
            {val || ""}
          </div>
        ))}

        {gameOver && !isLocked && (
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-black/75 backdrop-blur-xs">
            <p className="text-lg font-semibold text-white">No Moves Left</p>
            <p className="mt-1 text-xs text-zinc-300 tabular-nums">
              Final Score: {score}
            </p>
            <button
              type="button"
              onClick={restart}
              className="mf-btn-primary mt-4 px-4 py-2 text-xs font-semibold"
            >
              Try Again
            </button>
          </div>
        )}
      </div>

      {won && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300">
          You reached 2048! Keep going for an even higher score.
        </div>
      )}

      <p className="text-xs text-[var(--mf-text-muted)]">
        Use Arrow keys, WASD, or swipe to merge matching tiles.
      </p>
    </div>
  );
}
