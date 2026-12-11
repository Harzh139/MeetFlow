"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from "lucide-react";

interface SnakeGameProps {
  isPaused: boolean;
  isLocked: boolean;
  bestScore: number;
  onScoreSaved: (score: number) => void;
}

type Point = { x: number; y: number };
type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";

const GRID_SIZE = 18;
const INITIAL_SNAKE: Point[] = [
  { x: 9, y: 9 },
  { x: 8, y: 9 },
  { x: 7, y: 9 },
];

function spawnFood(snake: Point[]): Point {
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  const free: Point[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (free.length === 0) return { x: 0, y: 0 };
  return free[Math.floor(Math.random() * free.length)];
}

export function SnakeGame({
  isPaused,
  isLocked,
  bestScore,
  onScoreSaved,
}: SnakeGameProps) {
  const [snake, setSnake] = useState<Point[]>(INITIAL_SNAKE);
  const [food, setFood] = useState<Point>(() => spawnFood(INITIAL_SNAKE));
  const [score, setScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);

  const dirRef = useRef<Direction>("RIGHT");
  const nextDirRef = useRef<Direction>("RIGHT");
  const reportedRef = useRef(false);

  const restart = useCallback(() => {
    dirRef.current = "RIGHT";
    nextDirRef.current = "RIGHT";
    reportedRef.current = false;
    setSnake(INITIAL_SNAKE);
    setFood(spawnFood(INITIAL_SNAKE));
    setScore(0);
    setGameOver(false);
  }, []);

  const changeDirection = useCallback((next: Direction) => {
    const curr = dirRef.current;
    if (
      (curr === "UP" && next === "DOWN") ||
      (curr === "DOWN" && next === "UP") ||
      (curr === "LEFT" && next === "RIGHT") ||
      (curr === "RIGHT" && next === "LEFT")
    ) {
      return;
    }
    nextDirRef.current = next;
  }, []);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (isPaused || isLocked || gameOver) return;
      const key = e.key.toLowerCase();
      if (key === "arrowup" || key === "w") {
        e.preventDefault();
        changeDirection("UP");
      } else if (key === "arrowdown" || key === "s") {
        e.preventDefault();
        changeDirection("DOWN");
      } else if (key === "arrowleft" || key === "a") {
        e.preventDefault();
        changeDirection("LEFT");
      } else if (key === "arrowright" || key === "d") {
        e.preventDefault();
        changeDirection("RIGHT");
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [changeDirection, isPaused, isLocked, gameOver]);

  useEffect(() => {
    if (isPaused || isLocked || gameOver) return;

    const speedMs = Math.max(75, 145 - Math.floor(score / 40) * 8);
    const timer = window.setInterval(() => {
      setSnake((prev) => {
        const dir = nextDirRef.current;
        dirRef.current = dir;
        const head = prev[0];
        const nextHead: Point = {
          x: head.x + (dir === "RIGHT" ? 1 : dir === "LEFT" ? -1 : 0),
          y: head.y + (dir === "DOWN" ? 1 : dir === "UP" ? -1 : 0),
        };

        const hitWall =
          nextHead.x < 0 ||
          nextHead.x >= GRID_SIZE ||
          nextHead.y < 0 ||
          nextHead.y >= GRID_SIZE;
        const hitSelf = prev.some(
          (seg) => seg.x === nextHead.x && seg.y === nextHead.y
        );

        if (hitWall || hitSelf) {
          setGameOver(true);
          return prev;
        }

        const ateFood = nextHead.x === food.x && nextHead.y === food.y;
        const nextSnake = [nextHead, ...prev];
        if (ateFood) {
          setScore((s) => s + 10);
          setFood(spawnFood(nextSnake));
        } else {
          nextSnake.pop();
        }
        return nextSnake;
      });
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [isPaused, isLocked, gameOver, food, score]);

  useEffect(() => {
    if (gameOver && score > 0 && !reportedRef.current) {
      reportedRef.current = true;
      onScoreSaved(score);
    }
  }, [gameOver, score, onScoreSaved]);

  const snakeSet = new Map<string, number>();
  snake.forEach((p, idx) => snakeSet.set(`${p.x},${p.y}`, idx));

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full max-w-[380px] items-center justify-between text-xs">
        <div className="flex items-center gap-3">
          <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-semibold tabular-nums text-[var(--mf-text)]">
            Score: {score}
          </span>
          <span className="rounded-lg border border-[var(--mf-border)] bg-[var(--mf-bg-subtle)] px-3 py-1.5 font-medium tabular-nums text-[var(--mf-text-secondary)]">
            Best: {Math.max(bestScore, score)}
          </span>
        </div>
        <button
          type="button"
          onClick={restart}
          disabled={isLocked}
          className="mf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restart
        </button>
      </div>

      <div
        className="relative grid aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl border border-[var(--mf-border-strong)] bg-[#0b0b12] p-1.5"
        style={{
          gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          gap: "2px",
        }}
      >
        {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
          const x = idx % GRID_SIZE;
          const y = Math.floor(idx / GRID_SIZE);
          const key = `${x},${y}`;
          const segIdx = snakeSet.get(key);
          const isFood = food.x === x && food.y === y;
          return (
            <div
              key={key}
              className={`rounded-[3px] transition-colors duration-75 ${
                segIdx === 0
                  ? "bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.8)]"
                  : segIdx !== undefined
                    ? "bg-violet-600/85"
                    : isFood
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : "bg-white/[0.03]"
              }`}
            />
          );
        })}

        {gameOver && !isLocked && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 backdrop-blur-xs">
            <p className="text-lg font-semibold text-white">Game Over</p>
            <p className="mt-1 text-xs text-zinc-300 tabular-nums">
              Final Score: {score}
            </p>
            <button
              type="button"
              onClick={restart}
              className="mf-btn-primary mt-4 px-4 py-2 text-xs font-semibold"
            >
              Play Again
            </button>
          </div>
        )}
      </div>

      {/* Touch / Mobile D-Pad */}
      <div className="grid grid-cols-3 gap-1.5 sm:hidden">
        <div />
        <button
          type="button"
          onClick={() => changeDirection("UP")}
          className="mf-btn-secondary flex h-11 w-11 items-center justify-center"
          aria-label="Move up"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <div />
        <button
          type="button"
          onClick={() => changeDirection("LEFT")}
          className="mf-btn-secondary flex h-11 w-11 items-center justify-center"
          aria-label="Move left"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => changeDirection("DOWN")}
          className="mf-btn-secondary flex h-11 w-11 items-center justify-center"
          aria-label="Move down"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => changeDirection("RIGHT")}
          className="mf-btn-secondary flex h-11 w-11 items-center justify-center"
          aria-label="Move right"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      <p className="text-xs text-[var(--mf-text-muted)]">
        Use Arrow keys or WASD to steer. Collect emerald orbs to grow.
      </p>
    </div>
  );
}
