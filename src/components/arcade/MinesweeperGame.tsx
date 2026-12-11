"use client";

import React, { useEffect, useState } from "react";
import { Bomb, Flag, RotateCcw, Timer } from "lucide-react";

type MinesweeperLevel = "beginner" | "intermediate" | "expert";

const LEVELS: Record<
  MinesweeperLevel,
  { rows: number; cols: number; mines: number; label: string }
> = {
  beginner: { rows: 9, cols: 9, mines: 10, label: "Beginner" },
  intermediate: { rows: 10, cols: 12, mines: 20, label: "Medium" },
  expert: { rows: 12, cols: 14, mines: 34, label: "Hard" },
};

interface CellState {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
}

interface MinesweeperGameProps {
  isPaused: boolean;
  isLocked: boolean;
  bestScore: number;
  onWin: (secondsElapsed: number) => void;
}

function createEmptyGrid(rows: number, cols: number): CellState[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({
      mine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
    }))
  );
}

function populateMines(
  rows: number,
  cols: number,
  mines: number,
  safeR: number,
  safeC: number
): CellState[][] {
  const grid = createEmptyGrid(rows, cols);
  let placed = 0;
  while (placed < mines) {
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    if (grid[r][c].mine) continue;
    if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
    grid[r][c].mine = true;
    placed++;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c].mine) continue;
      let adj = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc].mine) {
            adj++;
          }
        }
      }
      grid[r][c].adjacent = adj;
    }
  }
  return grid;
}

function floodReveal(grid: CellState[][], startR: number, startC: number): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const queue: Array<[number, number]> = [[startR, startC]];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
    const cell = grid[r][c];
    if (cell.revealed || cell.flagged) continue;
    cell.revealed = true;
    if (cell.adjacent === 0 && !cell.mine) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr !== 0 || dc !== 0) queue.push([r + dr, c + dc]);
        }
      }
    }
  }
}

const NUMBER_COLORS: Record<number, string> = {
  1: "text-sky-400",
  2: "text-emerald-400",
  3: "text-rose-400",
  4: "text-violet-400",
  5: "text-amber-400",
  6: "text-cyan-400",
  7: "text-pink-400",
  8: "text-zinc-300",
};

export function MinesweeperGame({
  isPaused,
  isLocked,
  bestScore,
  onWin,
}: MinesweeperGameProps) {
  const [level, setLevel] = useState<MinesweeperLevel>("beginner");
  const cfg = LEVELS[level];
  const [grid, setGrid] = useState<CellState[][]>(() =>
    createEmptyGrid(cfg.rows, cfg.cols)
  );
  const [initialized, setInitialized] = useState(false);
  const [status, setStatus] = useState<"playing" | "won" | "lost">("playing");
  const [flagMode, setFlagMode] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  function reset(nextLevel: MinesweeperLevel = level) {
    const nextCfg = LEVELS[nextLevel];
    setLevel(nextLevel);
    setGrid(createEmptyGrid(nextCfg.rows, nextCfg.cols));
    setInitialized(false);
    setStatus("playing");
    setElapsed(0);
  }

  useEffect(() => {
    if (!initialized || status !== "playing" || isPaused || isLocked) return;
    const timer = window.setInterval(() => {
      setElapsed((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialized, status, isPaused, isLocked]);

  const flaggedCount = grid.flat().filter((c) => c.flagged).length;

  function toggleFlag(r: number, c: number) {
    if (isPaused || isLocked || status !== "playing") return;
    const next = grid.map((row) => row.map((cell) => ({ ...cell })));
    if (next[r][c].revealed) return;
    next[r][c].flagged = !next[r][c].flagged;
    setGrid(next);
  }

  function revealCell(r: number, c: number) {
    if (isPaused || isLocked || status !== "playing") return;
    if (flagMode) {
      toggleFlag(r, c);
      return;
    }

    let next: CellState[][];
    if (!initialized) {
      next = populateMines(cfg.rows, cfg.cols, cfg.mines, r, c);
      setInitialized(true);
    } else {
      next = grid.map((row) => row.map((cell) => ({ ...cell })));
    }

    const cell = next[r][c];
    if (cell.flagged || cell.revealed) return;

    if (cell.mine) {
      for (const row of next) {
        for (const item of row) {
          if (item.mine) item.revealed = true;
        }
      }
      setGrid(next);
      setStatus("lost");
      return;
    }

    floodReveal(next, r, c);

    const unrevealedSafe = next
      .flat()
      .filter((item) => !item.mine && !item.revealed).length;

    setGrid(next);
    if (unrevealedSafe === 0) {
      setStatus("won");
      onWin(Math.max(1, elapsed));
    }
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex rounded-xl border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] p-1">
          {(Object.keys(LEVELS) as MinesweeperLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => reset(lvl)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                level === lvl
                  ? "bg-[var(--mf-accent-soft)] text-[var(--mf-accent-text)]"
                  : "text-[var(--mf-text-secondary)] hover:text-[var(--mf-text)]"
              }`}
            >
              {LEVELS[lvl].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-1.5 font-semibold tabular-nums text-[var(--mf-text)]">
            <Bomb className="h-3.5 w-3.5 text-rose-400" />
            {Math.max(0, cfg.mines - flaggedCount)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-2.5 py-1.5 font-semibold tabular-nums text-[var(--mf-text)]">
            <Timer className="h-3.5 w-3.5 text-[var(--mf-accent-text)]" />
            {elapsed}s
          </span>
          <button
            type="button"
            onClick={() => setFlagMode((f) => !f)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              flagMode
                ? "border-amber-500/40 bg-amber-500/20 text-amber-300"
                : "border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] text-[var(--mf-text-secondary)]"
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            {flagMode ? "Flagging" : "Flag"}
          </button>
          <button
            type="button"
            onClick={() => reset(level)}
            disabled={isLocked}
            className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="max-w-full overflow-x-auto rounded-2xl border border-[var(--mf-border-strong)] bg-[#0b0b12] p-2.5">
        <div
          className="grid gap-1"
          style={{
            gridTemplateColumns: `repeat(${cfg.cols}, minmax(26px, 30px))`,
          }}
        >
          {grid.map((row, r) =>
            row.map((cell, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => revealCell(r, c)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggleFlag(r, c);
                }}
                disabled={isPaused || isLocked}
                className={`flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold transition ${
                  cell.revealed
                    ? cell.mine
                      ? "bg-rose-500/30 text-rose-300"
                      : "bg-white/[0.04] text-zinc-200"
                    : "border border-white/10 bg-zinc-800/90 hover:bg-zinc-700"
                }`}
              >
                {cell.revealed ? (
                  cell.mine ? (
                    <Bomb className="h-3.5 w-3.5" />
                  ) : cell.adjacent > 0 ? (
                    <span className={NUMBER_COLORS[cell.adjacent] ?? ""}>
                      {cell.adjacent}
                    </span>
                  ) : null
                ) : cell.flagged ? (
                  <Flag className="h-3.5 w-3.5 text-amber-400" />
                ) : null}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs">
        {status === "won" && (
          <span className="font-semibold text-emerald-400">
            Board cleared in {elapsed}s!
          </span>
        )}
        {status === "lost" && (
          <span className="font-semibold text-rose-400">
            Boom! Hit a mine. Try again.
          </span>
        )}
        {bestScore > 0 && (
          <span className="text-[var(--mf-text-muted)]">
            Personal best: {bestScore}s
          </span>
        )}
      </div>

      <p className="text-xs text-[var(--mf-text-muted)]">
        Click to reveal. Right-click or toggle Flag mode to mark mines.
      </p>
    </div>
  );
}
